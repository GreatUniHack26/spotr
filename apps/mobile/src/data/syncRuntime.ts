import { createSyncEngine, HttpSyncTransport, type SyncStore } from './sync';

export function attachSync<T extends SyncStore & { ownerId: string }>(store: T) {
  const listeners = new Set<() => void>();
  const url = process.env.EXPO_PUBLIC_SYNC_API_URL?.trim();
  const token = process.env.EXPO_PUBLIC_SYNC_API_TOKEN?.trim();
  let transport;
  try {
    if (url) transport = new HttpSyncTransport(url, store.ownerId, token);
  } catch {
    // Invalid build configuration must not prevent access to local data.
  }
  const sync = createSyncEngine({ store, transport, onRemoteEvents: () => listeners.forEach(listener => listener()) });
  return Object.assign(store, {
    sync,
    subscribeToRemoteWrites(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  });
}
