import { randomUUID } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
import { AppState } from 'react-native';
import assets from './clientAssets.json';
import { createStore } from './store';
import { attachSync } from './syncRuntime';

let opening: ReturnType<typeof openNativeStore> | undefined;

async function openNativeStore() {
  const db = await openDatabaseAsync('spotr.db');
  const repository = attachSync(await createStore(db, assets.migration, randomUUID, () => new Date().toISOString()));
  repository.sync.start();
  AppState.addEventListener('change', state => {
    if (state === 'active') {
      repository.sync.start();
      void repository.sync.syncNow();
    } else repository.sync.stop();
  });
  return repository;
}

export function openStore() {
  return opening ??= openNativeStore().catch(error => {
    opening = undefined;
    throw error;
  });
}
