import { randomUUID } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
import assets from './clientAssets.json';
import { createStore } from './store';

let opening: ReturnType<typeof createStore> | undefined;

export function openStore() {
  return opening ??= openDatabaseAsync('spotr.db')
    .then(db => createStore(db, assets.migration, randomUUID, () => new Date().toISOString()))
    .catch(error => {
      opening = undefined;
      throw error;
    });
}
