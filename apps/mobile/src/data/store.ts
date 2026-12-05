import { EVENT_SCHEMA_VERSION, type WorkoutEvent, type WorkoutStore } from '@spotr/domain';

type Value = number | string | null;
export interface Database {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, params: Value[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params: Value[]): Promise<T[]>;
  runAsync(sql: string, params: Value[]): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
type Identity = { owner_id: string; device_id: string };
type EventRow = Omit<WorkoutEvent, 'payload'> & { payload: string };

export async function createStore(db: Database, migration: string, uuid: () => string, now: () => string): Promise<WorkoutStore> {
  await db.execAsync('PRAGMA foreign_keys = ON');
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  if (version?.user_version === 0) {
    await db.execAsync(migration.replace(/COMMIT;\s*$/, `
      CREATE TABLE client_identity (slot INTEGER PRIMARY KEY CHECK (slot = 1),
        owner_id TEXT NOT NULL REFERENCES users(id), device_id TEXT NOT NULL REFERENCES devices(id));
      PRAGMA user_version = 1;
      COMMIT;
    `));
  } else if (version?.user_version !== 1) {
    throw new Error('This workout database requires a different app version.');
  }
  let identity = await db.getFirstAsync<Identity>('SELECT owner_id, device_id FROM client_identity WHERE slot = 1', []);
  if (!identity) {
    const owner = uuid();
    const device = uuid();
    await db.withTransactionAsync(async () => {
      await db.runAsync('INSERT INTO users (id, display_name) VALUES (?, ?)', [owner, 'Local athlete']);
      await db.runAsync('INSERT INTO devices (id, owner_id, label) VALUES (?, ?, ?)', [device, owner, 'This device']);
      await db.runAsync('INSERT INTO client_identity VALUES (1, ?, ?)', [owner, device]);
    });
    identity = { owner_id: owner, device_id: device };
  }
  const { owner_id, device_id } = identity;
  let queue = Promise.resolve();
  function enqueue<T>(task: () => Promise<T>) {
    const result = queue.then(task);
    queue = result.then(() => {}, () => {});
    return result;
  }
  const appendBatch: WorkoutStore['appendBatch'] = entries => enqueue(async () => {
    const events: WorkoutEvent[] = [];
    await db.withTransactionAsync(async () => {
      for (const { streamId, body } of entries) {
        const event: WorkoutEvent = {
          ...body, id: uuid(), owner_id, device_id, stream_id: streamId,
          schema_version: EVENT_SCHEMA_VERSION, occurred_at: now(), device_sequence: 0, lamport: 0,
        };
        const create = body.event_type === 'command' && body.payload.operations.find(
          operation => operation.op === 'workout.create' || operation.op === 'routine.create',
        );
        if (create) {
          await db.runAsync('INSERT INTO streams (id, owner_id, kind) VALUES (?, ?, ?)',
            [streamId, owner_id, create.op === 'routine.create' ? 'routine' : 'workout']);
        }
        const clock = await db.getFirstAsync<{ device_sequence: number; lamport: number }>(
          `SELECT COALESCE(MAX(CASE WHEN device_id = ? THEN device_sequence END), 0) + 1 AS device_sequence,
            COALESCE(MAX(lamport), 0) + 1 AS lamport FROM events WHERE owner_id = ?`, [device_id, owner_id],
        );
        if (!clock) throw new Error('No SQLite event clock.');
        Object.assign(event, clock);
        await db.runAsync(
          `INSERT INTO events (id, owner_id, stream_id, device_id, device_sequence, lamport,
            event_type, target_event_id, schema_version, occurred_at, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [event.id, owner_id, streamId, device_id, event.device_sequence, event.lamport, event.event_type,
            event.target_event_id, event.schema_version, event.occurred_at, JSON.stringify(event.payload)],
        );
        events.push(event);
      }
    });
    return events;
  });
  return {
    listEvents: () => enqueue(async () => {
      const rows = await db.getAllAsync<EventRow>(
        'SELECT * FROM events WHERE owner_id = ? ORDER BY lamport, device_id, device_sequence, id', [owner_id],
      );
      return rows.map(row => ({ ...row, payload: JSON.parse(row.payload) }) as WorkoutEvent);
    }),
    appendBatch,
    async append(streamId, body) { return (await appendBatch([{ streamId, body }]))[0]; },
  };
}
