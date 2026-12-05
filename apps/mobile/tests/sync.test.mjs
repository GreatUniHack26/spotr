import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { makeWorkoutCommands, metricsFor } from '@spotr/domain';
import { createStore } from '../src/data/store.ts';
import { createSyncEngine, HttpSyncTransport } from '../src/data/sync.ts';

const migration = await readFile(new URL('../../../database/sqlite/001_initial.sql', import.meta.url), 'utf8');
const now = () => new Date().toISOString();
const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
const pull = async cursor => ({ streams: [], exercises: [], events: [], next_cursor: cursor, has_more: false, server_time: now() });
const ack = ids => ({ accepted_event_ids: ids, duplicate_event_ids: [], rejected: [], server_time: now() });

test('HTTP sync calls fetch without binding the transport as its receiver', async () => {
  const calls = [];
  const transport = new HttpSyncTransport('http://localhost', randomUUID(), undefined, function (url, options) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    calls.push([new URL(url).pathname, options.method]);
    return Promise.resolve(Response.json({}));
  });
  await transport.push({ streams: [], exercises: [], events: [] });
  await transport.pull(null, 1);
  assert.deepEqual(calls, [['/v1/sync/push', 'POST'], ['/v1/sync/pull', 'GET']]);
});

function open(file = ':memory:') {
  const sqlite = new DatabaseSync(file);
  return {
    close: () => sqlite.close(),
    execAsync: async sql => sqlite.exec(sql),
    getFirstAsync: async (sql, params) => sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, params) => sqlite.prepare(sql).all(...params),
    runAsync: async (sql, params) => sqlite.prepare(sql).run(...params),
    async withTransactionAsync(task) {
      sqlite.exec('BEGIN IMMEDIATE');
      try { await task(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}

async function logWorkout(store) {
  const commands = makeWorkoutCommands(store, clock);
  const workout = await commands.execute({ kind: 'start' }, null, 'manual', 'confirmed');
  const exercise = { id: randomUUID(), name: 'Bench press', category: 'strength', aliases: [] };
  const set = await commands.execute({
    kind: 'log', exercise, metrics: { reps: 8, weight: { value: 60, unit: 'kg' } },
  }, commands.project([workout]), 'manual', 'confirmed');
  return [workout, set];
}

test('backfills legacy workouts and persists an offline queue across reopen, then pushes in bounded batches', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-sync-'));
  const file = join(directory, 'spotr.db');
  let db = open(file);
  try {
    const old = await createStore(db, migration, randomUUID, now);
    const events = await logWorkout(old);
    await db.execAsync('DROP TABLE sync_outbox; DROP TABLE sync_exercise_outbox; DROP TABLE sync_state;');
    db.close();
    db = open(file);
    const store = await createStore(db, migration, randomUUID, now);
    const disconnected = createSyncEngine({ store });
    await disconnected.syncNow();
    assert.equal(disconnected.getStatus().status, 'unconfigured');
    assert.equal(disconnected.getStatus().pendingCount, 2);
    const sent = [];
    const engine = createSyncEngine({ store, batchSize: 1, transport: {
      pull,
      async push(batch) {
        assert.equal(batch.streams[0].id, events[0].stream_id);
        sent.push(...batch.events);
        return ack(batch.events.map(event => event.id));
      },
    } });
    const flight = engine.syncNow();
    assert.equal(engine.syncNow(), flight);
    await flight;
    assert.deepEqual(sent, events);
    assert.equal(await store.getPendingSyncCount(), 0);
    assert.ok((await store.getSyncState()).last_pushed_at);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('holds a lost acknowledgement until backoff elapses and accepts the duplicate on retry', async () => {
  const db = open();
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const events = await logWorkout(store);
    const seen = new Map();
    let attempts = 0;
    const engine = createSyncEngine({ store, baseRetryMs: 10_000, transport: {
      pull,
      async push(batch) {
        attempts++;
        if (attempts === 1) {
          batch.events.forEach(event => seen.set(event.id, event));
          throw new TypeError('Network request failed');
        }
        assert.deepEqual(batch.events, events);
        return { ...ack([]), duplicate_event_ids: [...seen.keys()] };
      },
    } });
    await engine.syncNow();
    assert.equal(engine.getStatus().status, 'offline');
    assert.equal(engine.getStatus().pendingCount, 2);
    const failed = await db.getAllAsync('SELECT attempts, next_retry_at FROM sync_outbox', []);
    assert.ok(failed.every(row => row.attempts === 1 && Date.parse(row.next_retry_at) > Date.now()));
    await engine.syncNow();
    assert.equal(attempts, 1);
    await db.runAsync('UPDATE sync_outbox SET next_retry_at = ?', ['2000-01-01T00:00:00.000Z']);
    await engine.syncNow();
    assert.equal(attempts, 2);
    assert.equal(engine.getStatus().pendingCount, 0);
    assert.equal(engine.getStatus().status, 'idle');
  } finally { db.close(); }
});

test('keeps permanently rejected events locally without sending them again', async () => {
  const db = open();
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const [first, second] = await logWorkout(store);
    let pushes = 0;
    const engine = createSyncEngine({ store, transport: { pull, async push() {
      pushes++;
      return { ...ack([first.id]), rejected: [{ event_id: second.id, reason: 'conflict' }] };
    } } });
    await engine.syncNow();
    await engine.syncNow();
    assert.equal(pushes, 1);
    assert.deepEqual(await store.listEvents(), [first, second]);
    assert.equal(engine.getStatus().status, 'error');
    assert.equal((await db.getFirstAsync('SELECT last_error FROM sync_outbox WHERE event_id = ?', [second.id])).last_error, 'conflict');
  } finally { db.close(); }
});

test('isolates a permanently rejected exercise, syncs unrelated writes and still pulls', async () => {
  const db = open();
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const events = await logWorkout(store);
    await store.importRoutines([{
      name: 'Imported', notes: '', exercises: [{ name: 'Unavailable machine', notes: '', sets: [{ reps: 5 }] }],
    }]);
    const remote = await store.listEvents();
    const rejectedExercise = (await store.listPendingSyncBatch(50, now())).exercises[0];
    let pullCount = 0;
    let rejectedRequests = 0;
    const accepted = [];
    const transport = new HttpSyncTransport('http://localhost', store.ownerId, undefined, async (url, options) => {
      if (options.method === 'GET') {
        pullCount++;
        return Response.json(await pull(new URL(url).searchParams.get('cursor')));
      }
      const batch = JSON.parse(options.body);
      if (batch.exercises.some(exercise => exercise.id === rejectedExercise.id)) {
        rejectedRequests++;
        return new Response(null, { status: 422 });
      }
      accepted.push(...batch.events.map(event => event.id));
      return Response.json(ack(batch.events.map(event => event.id)));
    });
    const sender = createSyncEngine({ store, transport });
    await sender.syncNow();
    assert.ok((await store.getSyncState()).last_pulled_at);
    assert.deepEqual(accepted, remote.map(event => event.id));
    assert.equal(sender.getStatus().status, 'error');
    assert.equal(sender.getStatus().pendingCount, 0);
    assert.equal(rejectedRequests, 2);
    assert.equal(pullCount, 1);
    const rejected = await db.getFirstAsync('SELECT synced_at, last_error FROM sync_exercise_outbox WHERE exercise_id = ?', [rejectedExercise.id]);
    assert.deepEqual({ ...rejected }, {
      synced_at: null, last_error: 'Sync server returned HTTP 422.',
    });
    assert.equal((await store.listImportedRoutines())[0].name, 'Imported');
    const reopened = await createStore(db, migration, randomUUID, now);
    await createSyncEngine({ store: reopened, transport }).syncNow();
    assert.equal(rejectedRequests, 2);
    assert.equal(pullCount, 2);
    assert.deepEqual((await reopened.listEvents()).slice(0, 2), events);
  } finally { db.close(); }
});

test('replicates personal routine exercises and replays pulled events from a different device', async () => {
  const origin = open();
  const target = open();
  try {
    const source = await createStore(origin, migration, randomUUID, now);
    const events = await logWorkout(source);
    await source.importRoutines([{
      name: 'Routine', notes: '', exercises: [{ name: 'Custom machine', notes: '', sets: [{ reps: 5 }] }],
    }]);
    const local = await createStore(target, migration, () => source.ownerId, now);
    assert.equal(local.ownerId, source.ownerId);
    let uploaded;
    await createSyncEngine({ store: source, transport: { pull, async push(batch) {
      uploaded = batch;
      return ack(batch.events.map(event => event.id));
    } } }).syncNow();
    assert.equal(uploaded.exercises[0].name, 'Custom machine');
    assert.equal(uploaded.events[2].payload.operations[1].block.exercise_id, uploaded.exercises[0].id);
    const arrivals = [];
    const receiver = createSyncEngine({ store: local, onRemoteEvents: added => arrivals.push(...added), transport: {
      async pull(cursor) {
        return cursor ? pull(cursor) : { ...uploaded, next_cursor: '3', server_time: now(), has_more: false };
      },
      async push() { assert.fail('Pull must not enqueue remote writes'); },
    } });
    await receiver.syncNow();
    await receiver.syncNow();
    assert.equal(arrivals.length, 3);
    assert.notEqual(events[0].device_id, (await target.getFirstAsync('SELECT device_id FROM client_identity', [])).device_id);
    assert.equal(await local.getPendingSyncCount(), 0);
    assert.equal((await local.getSyncState()).pull_cursor, '3');
    const projection = makeWorkoutCommands(local, clock).project(await local.listEvents());
    assert.deepEqual(metricsFor(projection.sets[0].record), { reps: 8, weight: { value: 60, unit: 'kg' } });
    assert.equal((await local.listImportedRoutines())[0].name, 'Routine');
    const reopened = await createStore(target, migration, randomUUID, now);
    assert.equal(await reopened.getPendingSyncCount(), 0);
  } finally { origin.close(); target.close(); }
});

const apiUrl = process.env.SPOTR_TEST_SYNC_API_URL;
test('SQLite -> HttpSyncTransport -> FastAPI/Postgres -> second SQLite device', { skip: !apiUrl }, async () => {
  const first = open();
  const second = open();
  try {
    const source = await createStore(first, migration, randomUUID, now);
    const original = await logWorkout(source);
    let assigned = false;
    const target = await createStore(second, migration, () => {
      if (assigned) return randomUUID();
      assigned = true;
      return source.ownerId;
    }, now);
    const transport = new HttpSyncTransport(apiUrl, source.ownerId, process.env.SPOTR_TEST_SYNC_TOKEN);
    const sender = createSyncEngine({ store: source, transport, batchSize: 1 });
    await sender.syncNow();
    assert.equal(sender.getStatus().status, 'idle', sender.getStatus().lastError);
    assert.equal(sender.getStatus().pendingCount, 0);
    const receiver = createSyncEngine({ store: target, transport, batchSize: 1 });
    await receiver.syncNow();
    assert.equal(receiver.getStatus().status, 'idle', receiver.getStatus().lastError);
    const received = await target.listEvents();
    assert.deepEqual(received.map(row => row.id), original.map(row => row.id));
    assert.deepEqual(received.map(row => row.payload), original.map(row => row.payload));
    assert.equal((await target.getPendingSyncCount()), 0);
  } finally { first.close(); second.close(); }
});
