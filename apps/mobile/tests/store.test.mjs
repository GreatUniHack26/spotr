import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { defaultExerciseCatalogue, makeWorkoutCommands, metricsFor, parseCommand, parseHevyRoutinePage } from '@spotr/domain';
import { commitCommand } from '../src/data/commands.ts';
import { createStore } from '../src/data/store.ts';
import { recentWorkoutActions } from '../src/ui/activity.ts';

const migration = await readFile(new URL('../../../database/sqlite/001_initial.sql', import.meta.url), 'utf8');
const assets = JSON.parse(await readFile(new URL('../src/data/clientAssets.json', import.meta.url), 'utf8'));
const now = () => '2026-12-05T09:00:00.000Z';

async function hevyRoutine() {
  const fixture = new URL('../../../packages/domain/tests/fixtures/hevy-routines.json', import.meta.url);
  return parseHevyRoutinePage(JSON.parse(await readFile(fixture, 'utf8'))).routines[0];
}

function connect(file) {
  const database = new DatabaseSync(file);
  return {
    close: () => database.close(),
    execAsync: sql => database.exec(sql),
    getFirstAsync: (sql, params = []) => database.prepare(sql).get(...params) ?? null,
    getAllAsync: (sql, params = []) => database.prepare(sql).all(...params),
    runAsync: (sql, params) => database.prepare(sql).run(...params),
    async withTransactionAsync(task) {
      database.exec('BEGIN IMMEDIATE');
      try {
        await task();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('a concurrent workout start atomically rejects stale completion undo and finish writes', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const commands = makeWorkoutCommands(store, clock);
    await commands.execute(parseCommand({ text: 'bench press, 80 kg for 8' }, defaultExerciseCatalogue).intent,
      null, 'manual', 'confirmed');
    const active = commands.project(await store.listEvents());
    const finish = { event_type: 'command', target_event_id: null, payload: { source: 'manual', operations: [
      { op: 'workout.update', name: active.workout.name, notes: '', started_at: active.workout.started_at,
        timezone: 'UTC', status: 'completed', ended_at: now() },
    ] } };
    await store.append(active.streamId, finish);
    let next;
    const interrupted = makeWorkoutCommands({ ...store,
      async append(stream, body, expectedCount) {
        // Simulate another tab committing after execute's snapshot, before append's transaction.
        next = await commands.execute(parseCommand({ text: 'start squat' }, defaultExerciseCatalogue).intent,
          null, 'manual', 'confirmed');
        return store.append(stream, body, expectedCount);
      },
    }, clock);
    await assert.rejects(interrupted.execute({ kind: 'undo', target: 'action' }, null, 'manual', 'confirmed'), /data changed/);
    const events = await store.listEvents();
    assert.equal(commands.project(events).streamId, next.stream_id);
    assert.equal(events.filter(event => event.event_type === 'undo').length, 0);
    await assert.rejects(store.append(active.streamId, finish, events.length - 1), /data changed/);
    assert.equal((await store.listEvents()).length, events.length);
  } finally { db.close(); }
});

test('applies the accepted migration, reopens durable data and replays correction, same again and undo', async () => {
  assert.equal(assets.migration, migration);
  const directory = await mkdtemp(join(tmpdir(), 'spotr-sqlite-'));
  let db = connect(join(directory, 'workout.db'));
  try {
    const store = await createStore(db, assets.migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = async text => commands.execute(parseCommand({ text }, defaultExerciseCatalogue).intent,
      commands.project(await store.listEvents()), 'manual', 'confirmed');
    const start = await run('start bench press');
    const set = await run('60 kg for 8');
    const correction = await run('that was 7 reps');
    assert.equal(correction.payload.operations[0].corrects_event_id, set.id);
    assert.equal(correction.payload.operations[0].set.id, set.payload.operations[0].set.id);
    await run('same again');
    await run('undo');
    const undoCorrection = await run('undo');
    assert.equal(undoCorrection.target_event_id, correction.id);
    const before = await store.listEvents();
    assert.deepEqual(before.map(event => event.lamport), [1, 2, 3, 4, 5, 6]);
    assert.ok(before.every(event => event.owner_id === start.owner_id && event.device_id === start.device_id));
    assert.throws(() => db.execAsync('UPDATE events SET lamport = 100'), /append-only/);
    await assert.rejects(store.append(start.stream_id, { event_type: 'undo', target_event_id: randomUUID(), payload: {} }));
    db.close();
    db = connect(join(directory, 'workout.db'));
    const reopened = await createStore(db, assets.migration, randomUUID, now);
    assert.deepEqual(await reopened.listEvents(), before);
    const workout = commands.project([...before].reverse());
    assert.equal(workout?.sets.length, 1);
    assert.deepEqual(metricsFor(workout.sets[0].record), { reps: 8, weight: { value: 60, unit: 'kg' } });
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('committing uses corrections saved by another client since the last render', async () => {
  const first = connect(':memory:');
  try {
    const store = await createStore(first, migration, randomUUID, now);
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const commands = makeWorkoutCommands(store, clock);
    const otherCommands = makeWorkoutCommands(store, clock);
    const intent = text => parseCommand({ text }, defaultExerciseCatalogue).intent;
    await commitCommand(store, commands, intent('start bench press'), 'manual', 'confirmed');
    const before = await commitCommand(store, commands, intent('60 kg for 8'), 'manual', 'confirmed');
    const correction = await otherCommands.execute(intent('that was 7 reps'), otherCommands.project(before), 'manual', 'confirmed');
    const after = await commitCommand(store, commands, intent('correct 65 kg'), 'manual', 'confirmed');
    assert.equal(after.at(-1).payload.operations[0].corrects_event_id, correction.id);
    assert.deepEqual(metricsFor(commands.project(after).sets[0].record), { reps: 7, weight: { value: 65, unit: 'kg' } });
  } finally {
    first.close();
  }
});

test('persists imported targets and personal exercises without creating a workout', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-routines-'));
  const path = join(directory, 'workout.db');
  let db = connect(path);
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const routine = await hevyRoutine();
    assert.deepEqual(await store.listImportedRoutines(), []);
    const written = await store.importRoutines([routine, { ...routine, name: 'Second routine' }]);
    db.close();
    db = connect(path);
    const reopened = await createStore(db, migration, randomUUID, now);
    assert.deepEqual(await reopened.listImportedRoutines(), written);
    assert.equal(written[0].name, 'Second routine');
    const [bench, custom] = written[0].blocks;
    assert.equal(bench.exercise_id, defaultExerciseCatalogue.find(exercise => exercise.aliases.includes('flat bench')).id);
    assert.equal(bench.notes, 'Pause at the bottom.');
    assert.equal(bench.group_id, custom.group_id);
    assert.equal(written[0].sets[1].notes, '8–12 reps');
    assert.equal(written[0].sets[1].status, 'planned');
    assert.deepEqual(written[0].sets[1].actual, []);
    assert.deepEqual(written[0].sets[1].targets.map(({ code, value, unit }) => [code, value, unit]),
      [['weight', 60, 'kg'], ['rest', 90, 's']]);
    const exercises = await db.getAllAsync('SELECT id, name FROM exercises');
    assert.deepEqual(exercises.map(({ id, name }) => [id, name]), [[custom.exercise_id, custom.exercise_name]]);
    assert.equal(written[1].blocks[1].exercise_id, custom.exercise_id);
    const events = await reopened.listEvents();
    assert.deepEqual(events.map(event => [event.lamport, event.payload.source]), [[1, 'import'], [2, 'import']]);
    const commands = makeWorkoutCommands(reopened, { uuid: randomUUID, now, timezone: () => 'UTC' });
    assert.equal(commands.project(events), null);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('an import failure rolls back every routine and custom exercise in the batch', async () => {
  const db = connect(':memory:');
  try {
    const routine = await hevyRoutine();
    const store = await createStore(db, migration, randomUUID, now);
    await assert.rejects(store.importRoutines([routine, {
      ...routine, exercises: [{ name: ' ', notes: '', sets: [], superset: undefined }],
    }]), /CHECK constraint failed/);
    assert.deepEqual(await store.listEvents(), []);
    assert.deepEqual(await db.getAllAsync('SELECT id FROM exercises'), []);
    assert.deepEqual(await db.getAllAsync('SELECT id FROM streams'), []);
  } finally {
    db.close();
  }
});

test('routine imports do not displace workout events from the Activity list', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const workoutEvents = await commitCommand(store, commands,
      parseCommand({ text: 'start bench press' }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    const routine = await hevyRoutine();
    await store.importRoutines(Array.from({ length: 50 }, () => routine));
    const events = await store.listEvents();
    assert.equal(events.length, 51);
    assert.deepEqual(recentWorkoutActions(events), workoutEvents);
    assert.deepEqual(recentWorkoutActions(events.slice(1)), []);
  } finally {
    db.close();
  }
});

test('undo last set skips a newer exercise start and keeps plain undo unchanged', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = text => commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    await run('start bench press');
    const firstSet = (await run('60 kg for 8')).at(-1);
    const correction = (await run('that was 7 reps')).at(-1);
    const nextExercise = (await run('start squat')).at(-1);
    const afterCorrectionUndo = await run('undo last set');
    assert.equal(afterCorrectionUndo.at(-1).target_event_id, correction.id);
    assert.equal(commands.project(afterCorrectionUndo).blocks.length, 2);
    const afterSetUndo = await run('undo last set');
    assert.equal(afterSetUndo.at(-1).target_event_id, firstSet.id);
    assert.equal(commands.project(afterSetUndo).sets.length, 0);
    await assert.rejects(run('undo last set'), /no set to undo/);
    assert.equal((await run('undo')).at(-1).target_event_id, nextExercise.id);
  } finally {
    db.close();
  }
});

test('a named log starts or switches exercise atomically and reuses the matching active block', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = text => commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'voice', 'confirmed');
    const first = await run('bench press, eighty kilos, eight reps');
    const ops = first[0].payload.operations;
    assert.deepEqual(ops.map(op => op.op), ['workout.create', 'block.put', 'set.put']);
    const bench = ops[1].block;
    assert.equal(ops[2].set.block_id, bench.id);
    assert.deepEqual(metricsFor(ops[2].set), { reps: 8, weight: { value: 80, unit: 'kg' } });

    const second = (await run('bench press, 82.5 kg for 8')).at(-1);
    assert.deepEqual(second.payload.operations.map(op => op.op), ['set.put']);
    assert.equal(second.payload.operations[0].set.block_id, bench.id);

    const third = (await run('squat, 100 kg for 8')).at(-1);
    assert.deepEqual(third.payload.operations.map(op => op.op), ['block.put', 'set.put']);
    const squat = third.payload.operations[0].block;
    assert.notEqual(squat.exercise_id, bench.exercise_id);
    assert.equal(third.payload.operations[1].set.block_id, squat.id);
    assert.equal(commands.project(await store.listEvents()).activeBlock.id, squat.id);
    const undone = commands.project(await run('undo last set'));
    assert.deepEqual(undone.blocks.map(block => block.id), [bench.id, squat.id]);
    assert.equal(undone.sets.length, 2);
  } finally {
    db.close();
  }
});
