import {
  compile, compileRoutineImport, currentWorkout, EVENT_SCHEMA_VERSION, importedRoutineFromEvent, matchImportedExercise,
  type EventBody, type Exercise, type ImportedRoutine, type Metrics, type SavedRoutine, type SetRecord,
  type Source, type WorkoutEvent, type WorkoutStore,
} from '@spotr/domain';
import { exerciseNameKey, exerciseNameMatches } from '@spotr/domain/exerciseLookup';
import type { EquipmentPreference } from '@spotr/domain/equipmentPreference';
import type { CustomEquipment } from '@spotr/domain/loadGuidance';
import type { SyncEquipmentPreference, SyncExercise, SyncRows, SyncState, SyncStore, SyncStream } from './sync';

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
type ExerciseRow = Omit<SyncExercise, 'equipment'> & { equipment: string };
type PendingEvent = EventRow & { attempts: number; next_retry_at: string | null };
type CustomExercise = Exercise & { equipment: readonly string[] };
type CustomExerciseRow = Omit<CustomExercise, 'equipment' | 'aliases'> & { equipment: string };
const pending = 'synced_at IS NULL AND (last_error IS NULL OR next_retry_at IS NOT NULL)';
const eventColumns = 'id, owner_id, stream_id, device_id, device_sequence, lamport, event_type, target_event_id, schema_version, occurred_at, payload';
const exerciseColumns = 'id, owner_id, name, category, equipment, instructions, archived_at, created_at, updated_at';

export async function createStore(db: Database, migration: string, uuid: () => string, now: () => string) {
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
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS sync_outbox (event_id TEXT PRIMARY KEY, enqueued_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, next_retry_at TEXT, synced_at TEXT);
      CREATE TABLE IF NOT EXISTS sync_exercise_outbox (exercise_id TEXT PRIMARY KEY, enqueued_at TEXT NOT NULL, synced_at TEXT);
      CREATE TABLE IF NOT EXISTS sync_state (slot INTEGER PRIMARY KEY CHECK (slot = 1),
        pull_cursor TEXT, last_pushed_at TEXT, last_pulled_at TEXT);
      CREATE TABLE IF NOT EXISTS exercise_equipment_preferences (
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, exercise_id TEXT NOT NULL,
        id TEXT NOT NULL, revision INTEGER NOT NULL, preference TEXT NOT NULL,
        synced INTEGER NOT NULL DEFAULT 0, last_error TEXT,
        PRIMARY KEY (owner_id, exercise_id));
      INSERT OR IGNORE INTO sync_state (slot) VALUES (1);
    `);
    const exerciseOutboxColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sync_exercise_outbox)', []);
    if (!exerciseOutboxColumns.some(column => column.name === 'last_error')) {
      await db.execAsync('ALTER TABLE sync_exercise_outbox ADD COLUMN last_error TEXT');
    }
    await db.runAsync('INSERT OR IGNORE INTO sync_outbox (event_id, enqueued_at) SELECT id, occurred_at FROM events', []);
    await db.runAsync('INSERT OR IGNORE INTO sync_exercise_outbox (exercise_id, enqueued_at) SELECT id, created_at FROM exercises WHERE owner_id IS NOT NULL', []);
  });
  let queue = Promise.resolve();
  const localWrites = new Set<() => void>();
  const equipmentChanges = new Set<(id: string) => void>();
  function notifyLocalWrite() {
    for (const listener of localWrites) {
      try { listener(); } catch { /* The write is already committed. */ }
    }
  }
  function enqueue<T>(task: () => Promise<T>) {
    const result = queue.then(task);
    queue = result.then(() => {}, () => {});
    return result;
  }
  function notifyEquipmentChange(id: string) {
    for (const listener of equipmentChanges) {
      try { listener(id); } catch { /* The write is already committed. */ }
    }
  }
  async function equipmentPreference(id: string) {
    const row = await db.getFirstAsync<{ preference: string }>(
      'SELECT preference FROM exercise_equipment_preferences WHERE owner_id = ? AND exercise_id = ?', [owner_id, id],
    );
    return row ? JSON.parse(row.preference) as EquipmentPreference | null : null;
  }
  async function writeEquipmentPreference(row: SyncEquipmentPreference, synced: number) {
    const prior = await db.getFirstAsync<{ id: string; revision: number }>(
      'SELECT id, revision FROM exercise_equipment_preferences WHERE owner_id = ? AND exercise_id = ?',
      [owner_id, row.exercise_id],
    );
    if (prior && (prior.revision > row.revision || (prior.revision === row.revision && prior.id >= row.id))) return false;
    await db.runAsync(
      `INSERT INTO exercise_equipment_preferences (owner_id, exercise_id, id, revision, preference, synced)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, exercise_id) DO UPDATE
       SET id = excluded.id, revision = excluded.revision, preference = excluded.preference,
           synced = excluded.synced, last_error = NULL`,
      [owner_id, row.exercise_id, row.id, row.revision, JSON.stringify(row.preference), synced],
    );
    return true;
  }
  async function setEquipmentPreference(exercise_id: string, preference: EquipmentPreference | null) {
    const prior = await db.getFirstAsync<{ revision: number }>(
      'SELECT revision FROM exercise_equipment_preferences WHERE owner_id = ? AND exercise_id = ?', [owner_id, exercise_id],
    );
    const revision = Math.max(Date.parse(now()), (prior?.revision ?? 0) + 1);
    return writeEquipmentPreference({ id: uuid(), owner_id, exercise_id, revision, preference }, 0);
  }
  async function appendEvent(streamId: string, body: EventBody) {
    const event: WorkoutEvent = {
      ...body, id: uuid(), owner_id, device_id, stream_id: streamId,
      schema_version: EVENT_SCHEMA_VERSION, occurred_at: now(), device_sequence: 0, lamport: 0,
    };
    if (body.event_type === 'command') {
      const create = body.payload.operations.find(op => op.op === 'workout.create' || op.op === 'routine.create');
      if (create) await db.runAsync('INSERT INTO streams (id, owner_id, kind) VALUES (?, ?, ?)',
        [streamId, owner_id, create.op === 'routine.create' ? 'routine' : 'workout']);
    }
    const clock = await db.getFirstAsync<{ device_sequence: number; lamport: number }>(
      `SELECT COALESCE(MAX(CASE WHEN device_id = ? THEN device_sequence END), 0) + 1 AS device_sequence,
        COALESCE(MAX(lamport), 0) + 1 AS lamport FROM events WHERE owner_id = ?`, [device_id, owner_id],
    );
    if (!clock) throw new Error('No SQLite event clock.');
    Object.assign(event, clock);
    await db.runAsync(
      `INSERT INTO events (${eventColumns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, eventValues(event),
    );
    await db.runAsync('INSERT INTO sync_outbox (event_id, enqueued_at) VALUES (?, ?)', [event.id, event.occurred_at]);
    return event;
  }

  async function readCustomExercises(): Promise<CustomExercise[]> {
    const rows = await db.getAllAsync<CustomExerciseRow>(
      'SELECT id, name, category, equipment FROM exercises WHERE owner_id = ? AND archived_at IS NULL ORDER BY name COLLATE NOCASE, id',
      [owner_id],
    );
    return rows.map(row => ({ ...row, aliases: [], equipment: JSON.parse(row.equipment) as string[] }));
  }

  async function upsertCustomExercise(name: string, equipment: CustomEquipment = 'unknown'): Promise<CustomExercise> {
    const key = exerciseNameKey(name);
    const prior = key && (await readCustomExercises()).find(exercise => exerciseNameKey(exercise.name) === key);
    if (prior) return prior;
    const exercise: CustomExercise = {
      id: uuid(), name, category: 'other', aliases: [], equipment: equipment === 'unknown' ? [] : [equipment],
    };
    await db.runAsync('INSERT INTO exercises (id, owner_id, name, category, equipment) VALUES (?, ?, ?, ?, ?)',
      [exercise.id, owner_id, exercise.name, exercise.category, JSON.stringify(exercise.equipment)]);
    await db.runAsync('INSERT INTO sync_exercise_outbox (exercise_id, enqueued_at) VALUES (?, ?)', [exercise.id, now()]);
    return exercise;
  }

  async function resolveExercise(name: string): Promise<Exercise> {
    return matchImportedExercise(name) ?? upsertCustomExercise(name);
  }

  function resolveCustomName(input: string, equipment?: CustomEquipment) {
    const name = input.trim().replace(/\s+/g, ' ');
    if (!exerciseNameKey(name) || name.length > 100) throw new Error('Enter an exercise name up to 100 characters.');
    const matches = exerciseNameMatches(name);
    if (matches.length > 1) throw new Error('More than one exercise matches that name.');
    return matches[0] ?? upsertCustomExercise(name, equipment);
  }

  const readEvent = (row: EventRow) => ({ ...row, payload: JSON.parse(row.payload) }) as WorkoutEvent;
  async function readEvents() {
    const rows = await db.getAllAsync<EventRow>(
      'SELECT * FROM events WHERE owner_id = ? ORDER BY lamport, device_id, device_sequence, id', [owner_id],
    );
    return rows.map(readEvent);
  }
  function eventValues(event: WorkoutEvent): Value[] {
    return [event.id, event.owner_id, event.stream_id, event.device_id, event.device_sequence, event.lamport,
      event.event_type, event.target_event_id, event.schema_version, event.occurred_at, JSON.stringify(event.payload)];
  }
  const readState = async () => {
    const state = await db.getFirstAsync<SyncState>('SELECT pull_cursor, last_pushed_at, last_pulled_at FROM sync_state WHERE slot = 1', []);
    if (!state) throw new Error('Missing SQLite sync state.');
    return state;
  };
  const appendBatch = (entries: Parameters<WorkoutStore['appendBatch']>[0], expectedEventCount?: number) => enqueue(async () => {
    const events: WorkoutEvent[] = [];
    await db.withTransactionAsync(async () => {
      if (expectedEventCount !== undefined) {
        const current = await db.getFirstAsync<{ count: number }>(
          'SELECT COUNT(*) AS count FROM events WHERE owner_id = ?', [owner_id]);
        if (current?.count !== expectedEventCount) throw new Error('Workout data changed. Try again.');
      }
      for (const { streamId, body } of entries) events.push(await appendEvent(streamId, body));
    });
    if (events.length) notifyLocalWrite();
    return events;
  });
  return {
    ownerId: owner_id,
    listEvents: () => enqueue(readEvents),
    listCustomExercises: () => enqueue(readCustomExercises),
    getEquipmentPreference: (id: string) => enqueue(() => equipmentPreference(id)),
    subscribeToEquipmentPreferences(listener: (id: string) => void) {
      equipmentChanges.add(listener);
      return () => { equipmentChanges.delete(listener); };
    },
    setEquipmentPreference: (id: string, preference: EquipmentPreference | null) => enqueue(async () => {
      await db.withTransactionAsync(async () => { await setEquipmentPreference(id, preference); });
      notifyEquipmentChange(id);
      notifyLocalWrite();
    }),
    getCustomExerciseEquipment: (id: string) => enqueue(async () => {
      const row = await db.getFirstAsync<{ equipment: string }>(
        'SELECT equipment FROM exercises WHERE owner_id = ? AND id = ?', [owner_id, id],
      );
      return row ? JSON.parse(row.equipment) as string[] : [];
    }),
    createCustomExercise: (name: string, equipment: CustomEquipment = 'unknown') => enqueue(async () => {
      let exercise!: Exercise;
      let saved = false;
      await db.withTransactionAsync(async () => {
        exercise = await resolveCustomName(name, equipment);
        if (equipment !== 'unknown' && !await equipmentPreference(exercise.id)) {
          saved = await setEquipmentPreference(exercise.id, { equipment });
        }
      });
      if (saved) notifyEquipmentChange(exercise.id);
      notifyLocalWrite();
      return exercise;
    }),
    logCustomExercise: (name: string, metrics: Metrics, source: Source, review: SetRecord['review_state'],
      timezone: string, preference?: EquipmentPreference) => enqueue(async () => {
      let events!: WorkoutEvent[];
      let preferenceId: string | undefined;
      await db.withTransactionAsync(async () => {
        const exercise = await resolveCustomName(name);
        if (preference) {
          await setEquipmentPreference(exercise.id, preference);
          preferenceId = exercise.id;
        }
        const prior = await readEvents();
        const { streamId, body } = compile({ kind: 'log', metrics, exercise }, currentWorkout(prior),
          { uuid, now: now(), timezone, source, review });
        events = [...prior, await appendEvent(streamId, body)];
      });
      if (preferenceId) notifyEquipmentChange(preferenceId);
      notifyLocalWrite();
      return events;
    }),
    appendBatch: entries => appendBatch(entries),
    async append(streamId, body, expectedEventCount) {
      return (await appendBatch([{ streamId, body }], expectedEventCount))[0];
    },
    importRoutines: (routines: readonly ImportedRoutine[]) => enqueue(async () => {
      const imported: SavedRoutine[] = [];
      await db.withTransactionAsync(async () => {
        for (const routine of routines) {
          const operations = await compileRoutineImport(routine, uuid, resolveExercise);
          const event = await appendEvent(uuid(), { event_type: 'command', target_event_id: null, payload: { source: 'import', operations } });
          const saved = importedRoutineFromEvent(event);
          if (!saved) throw new Error('Could not save the imported routine.');
          imported.push(saved);
        }
      });
      if (imported.length) notifyLocalWrite();
      return imported.reverse();
    }),
    listImportedRoutines: () => enqueue(async () => {
      const rows = await db.getAllAsync<EventRow>(
        `SELECT e.* FROM events e INNER JOIN streams s ON s.id = e.stream_id
          WHERE e.owner_id = ? AND s.kind = 'routine' ORDER BY e.lamport DESC, e.device_id DESC, e.device_sequence DESC, e.id DESC`,
        [owner_id],
      );
      return rows.map(row => importedRoutineFromEvent(readEvent(row))).filter(routine => routine !== null);
    }),
    listPendingSyncBatch: (limit: number, at: string) => enqueue(async () => {
      const pendingEvents = await db.getAllAsync<PendingEvent>(
        `SELECT e.*, o.attempts, o.next_retry_at FROM sync_outbox o JOIN events e ON e.id = o.event_id
         WHERE e.owner_id = ? AND ${pending} ORDER BY e.lamport, e.device_sequence, e.id LIMIT ?`, [owner_id, limit],
      );
      const blocked = pendingEvents.findIndex(event => event.next_retry_at !== null && event.next_retry_at > at);
      const ready = blocked === -1 ? pendingEvents : pendingEvents.slice(0, blocked);
      const exercises = (await db.getAllAsync<ExerciseRow>(
        `SELECT ${exerciseColumns} FROM exercises WHERE owner_id = ? AND id IN (
          SELECT exercise_id FROM sync_exercise_outbox WHERE synced_at IS NULL AND last_error IS NULL
          ORDER BY enqueued_at, exercise_id LIMIT ?)`, [owner_id, limit],
      )).map(row => ({ ...row, equipment: JSON.parse(row.equipment) as string[] }));
      const remaining = limit - exercises.length;
      const equipment_preferences = (await db.getAllAsync<Omit<SyncEquipmentPreference, 'preference'> & { preference: string }>(
        `SELECT id, owner_id, exercise_id, revision, preference FROM exercise_equipment_preferences
         WHERE owner_id = ? AND synced = 0 AND last_error IS NULL ORDER BY revision, id LIMIT ?`, [owner_id, remaining],
      )).map(row => ({ ...row, preference: JSON.parse(row.preference) as EquipmentPreference | null }));
      const events = ready.slice(0, remaining - equipment_preferences.length).map(row => {
        const event: Partial<PendingEvent> = { ...row };
        delete event.attempts;
        delete event.next_retry_at;
        return readEvent(event as EventRow);
      });
      const streamIds = [...new Set(events.map(event => event.stream_id))];
      const streams = streamIds.length ? await db.getAllAsync<SyncStream>(
        `SELECT * FROM streams WHERE owner_id = ? AND id IN (${streamIds.map(() => '?').join(', ')})`, [owner_id, ...streamIds],
      ) : [];
      return {
        streams, exercises, events, equipment_preferences,
        attempts: Math.max(0, ...ready.map(event => event.attempts)),
        nextRetryAt: blocked === -1 ? null : pendingEvents[blocked].next_retry_at,
      };
    }),
    markEventsSynced: (ids: readonly string[], at: string) => enqueue(async () => {
      if (!ids.length) return;
      await db.withTransactionAsync(async () => {
        for (const id of ids) await db.runAsync(
          'UPDATE sync_outbox SET synced_at = ?, last_error = NULL, next_retry_at = NULL WHERE event_id = ?', [at, id],
        );
        await db.runAsync('UPDATE sync_state SET last_pushed_at = ? WHERE slot = 1', [at]);
      });
    }),
    markExercisesSynced: (ids: readonly string[], at: string) => enqueue(async () => {
      if (!ids.length) return;
      await db.withTransactionAsync(async () => {
        for (const id of ids) await db.runAsync('UPDATE sync_exercise_outbox SET synced_at = ? WHERE exercise_id = ?', [at, id]);
        await db.runAsync('UPDATE sync_state SET last_pushed_at = ? WHERE slot = 1', [at]);
      });
    }),
    markEquipmentPreferencesSynced: (ids: readonly string[]) => enqueue(async () => {
      if (!ids.length) return;
      await db.withTransactionAsync(async () => {
        for (const id of ids) await db.runAsync('UPDATE exercise_equipment_preferences SET synced = 1 WHERE owner_id = ? AND id = ?', [owner_id, id]);
      });
    }),
    rejectEquipmentPreferenceSync: (id: string, reason: string) => enqueue(async () => {
      await db.withTransactionAsync(async () => {
        await db.runAsync('UPDATE exercise_equipment_preferences SET last_error = ? WHERE owner_id = ? AND id = ? AND synced = 0',
          [reason, owner_id, id]);
      });
    }),
    recordSyncFailures: (ids: readonly string[], reason: string, nextRetryAt: string | null) => enqueue(async () => {
      if (!ids.length) return;
      await db.withTransactionAsync(async () => {
        for (const id of ids) await db.runAsync(
          `UPDATE sync_outbox SET attempts = attempts + 1, last_error = ?, next_retry_at = ? WHERE event_id = ? AND ${pending}`,
          [reason, nextRetryAt, id],
        );
      });
    }),
    rejectExerciseSync: (id: string, reason: string) => enqueue(async () => {
      await db.withTransactionAsync(async () => {
        await db.runAsync('UPDATE sync_exercise_outbox SET last_error = ? WHERE exercise_id = ? AND synced_at IS NULL', [reason, id]);
      });
    }),
    getSyncState: () => enqueue(readState),
    applyRemoteSyncBatch: ({ streams, exercises, events, equipment_preferences = [], nextCursor, pulledAt }: SyncRows & {
      nextCursor: string | null; pulledAt: string;
    }) => enqueue(async () => {
      if ([...streams, ...exercises, ...events, ...equipment_preferences].some(row => row.owner_id !== owner_id)) {
        throw new Error('Sync response contains another owner’s data.');
      }
      const added: WorkoutEvent[] = [];
      const equipmentChanged = new Set<string>();
      await db.withTransactionAsync(async () => {
        for (const row of equipment_preferences) {
          if (await writeEquipmentPreference(row, 1)) equipmentChanged.add(row.exercise_id);
        }
        for (const stream of streams) await db.runAsync(
          'INSERT OR IGNORE INTO streams (id, owner_id, kind, created_at) VALUES (?, ?, ?, ?)',
          [stream.id, owner_id, stream.kind, stream.created_at],
        );
        for (const exercise of exercises) {
          await db.runAsync(`INSERT OR IGNORE INTO exercises (${exerciseColumns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [exercise.id, owner_id, exercise.name, exercise.category, JSON.stringify(exercise.equipment), exercise.instructions,
              exercise.archived_at, exercise.created_at, exercise.updated_at]);
          await db.runAsync('INSERT OR IGNORE INTO sync_exercise_outbox (exercise_id, enqueued_at, synced_at) VALUES (?, ?, ?)',
            [exercise.id, pulledAt, pulledAt]);
        }
        for (const event of events) {
          if (await db.getFirstAsync('SELECT id FROM events WHERE id = ?', [event.id])) continue;
          await db.runAsync('INSERT OR IGNORE INTO devices (id, owner_id, label) VALUES (?, ?, ?)',
            [event.device_id, owner_id, 'Synced device']);
          await db.runAsync(`INSERT OR IGNORE INTO events (${eventColumns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, eventValues(event));
          if (!await db.getFirstAsync('SELECT id FROM events WHERE id = ?', [event.id])) throw new Error('Synced event conflicts with local history.');
          await db.runAsync('INSERT INTO sync_outbox (event_id, enqueued_at, synced_at) VALUES (?, ?, ?)', [event.id, pulledAt, pulledAt]);
          added.push(event);
        }
        await db.runAsync('UPDATE sync_state SET pull_cursor = ?, last_pulled_at = ? WHERE slot = 1', [nextCursor, pulledAt]);
      });
      for (const id of equipmentChanged) notifyEquipmentChange(id);
      return added;
    }),
    getPendingSyncCount: () => enqueue(async () => {
      const result = await db.getFirstAsync<{ count: number }>(`SELECT
        (SELECT COUNT(*) FROM sync_outbox WHERE ${pending}) +
        (SELECT COUNT(*) FROM sync_exercise_outbox WHERE synced_at IS NULL AND last_error IS NULL) +
        (SELECT COUNT(*) FROM exercise_equipment_preferences WHERE synced = 0 AND last_error IS NULL) AS count`, []);
      return result?.count ?? 0;
    }),
    hasRejectedSyncWrites: () => enqueue(async () => Boolean(await db.getFirstAsync(
      `SELECT 1 FROM sync_outbox WHERE synced_at IS NULL AND last_error IS NOT NULL AND next_retry_at IS NULL
       UNION ALL SELECT 1 FROM sync_exercise_outbox WHERE synced_at IS NULL AND last_error IS NOT NULL
       UNION ALL SELECT 1 FROM exercise_equipment_preferences WHERE synced = 0 AND last_error IS NOT NULL LIMIT 1`, [],
    ))),
    subscribeToLocalWrites(listener: () => void) {
      localWrites.add(listener);
      return () => { localWrites.delete(listener); };
    },
  } satisfies WorkoutStore & SyncStore & {
    ownerId: string;
    getEquipmentPreference(id: string): Promise<EquipmentPreference | null>;
    setEquipmentPreference(id: string, preference: EquipmentPreference | null): Promise<void>;
    subscribeToEquipmentPreferences(listener: (id: string) => void): () => void;
    listCustomExercises(): Promise<CustomExercise[]>;
    getCustomExerciseEquipment(id: string): Promise<string[]>;
    createCustomExercise(name: string, equipment?: CustomEquipment): Promise<Exercise>;
    logCustomExercise(name: string, metrics: Metrics, source: Source, review: SetRecord['review_state'],
      timezone: string, preference?: EquipmentPreference): Promise<WorkoutEvent[]>;
    importRoutines(routines: readonly ImportedRoutine[]): Promise<SavedRoutine[]>;
    listImportedRoutines(): Promise<SavedRoutine[]>;
  };
}
