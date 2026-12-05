import type { Exercise, WorkoutEvent } from '@spotr/domain';
import type { EquipmentPreference } from '@spotr/domain/equipmentPreference';

export type SyncStream = { id: string; owner_id: string; kind: 'workout' | 'routine'; created_at: string };
export type SyncExercise = {
  id: string; owner_id: string; name: string; category: Exercise['category']; equipment: string[];
  instructions: string | null; archived_at: string | null; created_at: string; updated_at: string;
};
export type SyncEquipmentPreference = {
  id: string; owner_id: string; exercise_id: string; revision: number; preference: EquipmentPreference | null;
};
export type SyncRows = {
  streams: SyncStream[]; exercises: SyncExercise[]; events: WorkoutEvent[];
  equipment_preferences?: SyncEquipmentPreference[];
};
export type SyncState = { pull_cursor: string | null; last_pushed_at: string | null; last_pulled_at: string | null };
export type PushResult = {
  accepted_event_ids: string[]; duplicate_event_ids: string[];
  rejected: { event_id: string; reason: string }[]; server_time: string;
};
export type PullResult = SyncRows & { next_cursor: string | null; has_more: boolean; server_time: string };
export interface SyncTransport {
  push(rows: SyncRows): Promise<PushResult>;
  pull(cursor: string | null, limit: number): Promise<PullResult>;
}

export interface SyncStore {
  listPendingSyncBatch(limit: number, now: string): Promise<SyncRows & { attempts: number; nextRetryAt: string | null }>;
  markEventsSynced(ids: readonly string[], now: string): Promise<void>;
  markExercisesSynced(ids: readonly string[], now: string): Promise<void>;
  markEquipmentPreferencesSynced(ids: readonly string[]): Promise<void>;
  rejectEquipmentPreferenceSync(id: string, reason: string): Promise<void>;
  recordSyncFailures(ids: readonly string[], reason: string, nextRetryAt: string | null): Promise<void>;
  rejectExerciseSync(id: string, reason: string): Promise<void>;
  getSyncState(): Promise<SyncState>;
  applyRemoteSyncBatch(rows: SyncRows & { nextCursor: string | null; pulledAt: string }): Promise<WorkoutEvent[]>;
  getPendingSyncCount(): Promise<number>;
  hasRejectedSyncWrites(): Promise<boolean>;
  subscribeToLocalWrites(listener: () => void): () => void;
}

class SyncHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Sync server returned HTTP ${status}.`);
    this.status = status;
  }
}

export class HttpSyncTransport implements SyncTransport {
  private readonly origin: URL;
  private readonly ownerId: string;
  private readonly token?: string;
  private readonly request: typeof fetch;

  constructor(baseUrl: string, ownerId: string, token?: string, request = fetch) {
    this.origin = new URL(baseUrl);
    this.ownerId = ownerId;
    this.token = token;
    this.request = request;
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(this.origin.hostname);
    if (this.origin.protocol !== 'https:' && !(loopback && this.origin.protocol === 'http:')) {
      throw new Error('Sync requires an HTTPS API URL.');
    }
  }

  private async send<T>(url: URL, options: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const request = this.request;
      const response = await request(url.toString(), {
        ...options,
        headers: {
          ...options.headers,
          'X-Spotr-User-Id': this.ownerId,
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        signal: controller.signal,
      });
      if (!response.ok) throw new SyncHttpError(response.status);
      return await response.json() as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  push(rows: SyncRows): Promise<PushResult> {
    return this.send(new URL('/v1/sync/push', this.origin), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows),
    });
  }

  pull(cursor: string | null, limit: number): Promise<PullResult> {
    const url = new URL('/v1/sync/pull', this.origin);
    url.searchParams.set('limit', String(limit));
    if (cursor !== null) url.searchParams.set('cursor', cursor);
    return this.send(url, { method: 'GET' });
  }
}

export type SyncStatus = {
  status: 'idle' | 'syncing' | 'offline' | 'error' | 'unconfigured';
  pendingCount: number; lastSyncedAt: string | null; lastError: string | null;
};

export function createSyncEngine({
  store, transport, batchSize = 50, baseRetryMs = 1_000, maxRetryMs = 60_000, onRemoteEvents,
}: {
  store: SyncStore; transport?: SyncTransport; batchSize?: number; baseRetryMs?: number; maxRetryMs?: number;
  onRemoteEvents?: (events: WorkoutEvent[]) => void;
}) {
  const listeners = new Set<(status: SyncStatus) => void>();
  let status: SyncStatus = { status: transport ? 'idle' : 'unconfigured', pendingCount: 0, lastSyncedAt: null, lastError: null };
  let flight: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let detach: (() => void) | undefined;
  let wake = false;
  let failures = 0;
  let generation = 0;
  const now = () => new Date().toISOString();
  const delay = (attempts: number) => Math.min(maxRetryMs, baseRetryMs * 2 ** Math.min(attempts, 30));
  const limit = Math.max(1, Math.min(100, Math.floor(batchSize)));
  const isPermanent = (error: unknown) => error instanceof SyncHttpError &&
    error.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status);

  function update(next: Partial<SyncStatus>) {
    status = { ...status, ...next };
    listeners.forEach(listener => listener(status));
  }

  function schedule(ms: number) {
    if (!detach || !transport) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void syncNow(); }, Math.max(0, ms));
  }

  async function run(epoch: number) {
    if (!transport) {
      update({ pendingCount: await store.getPendingSyncCount() });
      return;
    }
    update({ status: 'syncing' });
    let retryAt: string | null = null;
    let pushLimit = limit;
    let pushError: string | null = null;
    try {
      while (epoch === generation) {
        const { streams, exercises, events, equipment_preferences: equipment = [], attempts, nextRetryAt } =
          await store.listPendingSyncBatch(pushLimit, now());
        retryAt = nextRetryAt;
        if (!events.length && !exercises.length && !equipment.length) break;
        try {
          const result = await transport.push({ streams, exercises, events, ...(equipment.length && { equipment_preferences: equipment }) });
          const confirmed = new Set([...result.accepted_event_ids, ...result.duplicate_event_ids]);
          const refused = new Map(result.rejected.map(item => [item.event_id, item.reason]));
          const accepted = events.filter(event => confirmed.has(event.id)).map(event => event.id);
          const missing: string[] = [];
          for (const event of events) {
            if (confirmed.has(event.id)) continue;
            const reason = refused.get(event.id);
            if (reason) {
              await store.recordSyncFailures([event.id], reason, null);
            } else missing.push(event.id);
          }
          await store.markExercisesSynced(exercises.map(exercise => exercise.id), now());
          await store.markEquipmentPreferencesSynced(equipment.map(preference => preference.id));
          await store.markEventsSynced(accepted, now());
          if (missing.length) throw new Error('Sync server did not acknowledge every event.');
        } catch (error) {
          if (isPermanent(error)) {
            if (error instanceof SyncHttpError && [400, 409, 413, 422].includes(error.status)) {
              if (events.length + exercises.length + equipment.length > 1) {
                pushLimit = 1;
              } else if (exercises.length) {
                await store.rejectExerciseSync(exercises[0].id, error.message);
              } else if (equipment.length) {
                await store.rejectEquipmentPreferenceSync(equipment[0].id, error.message);
              } else {
                await store.recordSyncFailures(events.map(event => event.id), error.message, null);
              }
              continue;
            }
            pushError = error instanceof Error ? error.message : 'Push failed.';
            break;
          }
          await store.recordSyncFailures(events.map(event => event.id), 'Push failed.',
            new Date(Date.now() + delay(Math.max(attempts, failures))).toISOString());
          throw error;
        }
      }
      let cursor = (await store.getSyncState()).pull_cursor;
      let more = true;
      while (more && epoch === generation) {
        const page = await transport.pull(cursor, limit);
        if (page.has_more && (!page.next_cursor || page.next_cursor === cursor)) throw new Error('Sync cursor did not advance.');
        const added = await store.applyRemoteSyncBatch({ ...page, nextCursor: page.next_cursor, pulledAt: now() });
        if (added.length) onRemoteEvents?.(added);
        more = page.has_more;
        cursor = page.next_cursor;
      }
      failures = 0;
      const rejected = await store.hasRejectedSyncWrites();
      if (epoch === generation) update({
        status: rejected || pushError ? 'error' : 'idle', lastSyncedAt: now(),
        lastError: pushError ?? (rejected ? 'The server rejected one or more changes. They are still stored on this device.' : null),
      });
      if (retryAt && !pushError) schedule(Date.parse(retryAt) - Date.now());
    } catch (error) {
      if (epoch === generation) {
        const offline = error instanceof TypeError || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name));
        update({ status: offline ? 'offline' : 'error', lastError: error instanceof Error ? error.message : 'Sync failed.' });
        if (!isPermanent(error)) schedule(delay(failures++));
      }
    } finally {
      update({ pendingCount: await store.getPendingSyncCount() });
    }
  }

  function syncNow(): Promise<void> {
    if (flight) return flight;
    clearTimeout(timer);
    const epoch = generation;
    flight = Promise.resolve().then(async () => {
      do {
        wake = false;
        await run(epoch);
      } while (wake && epoch === generation);
    }).catch(() => {
      update({ status: 'error', lastError: 'Could not read the local sync queue.' });
      schedule(delay(failures++));
    }).finally(() => {
      flight = undefined;
      if (wake) void syncNow();
    });
    return flight;
  }

  return {
    syncNow,
    start() {
      if (detach) return;
      detach = store.subscribeToLocalWrites(() => { wake = Boolean(flight); void syncNow(); });
      if (flight) wake = true;
      void syncNow();
    },
    stop() {
      detach?.();
      detach = undefined;
      clearTimeout(timer);
      wake = false;
      generation++;
    },
    getStatus: () => status,
    subscribe(listener: (status: SyncStatus) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
