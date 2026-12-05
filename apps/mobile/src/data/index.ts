import type { Exercise } from '@spotr/domain';
import { randomUUID } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
import assets from './clientAssets.json';
import { createStore } from './store';

export const exercises = assets.exercises as Exercise[];
let opening: ReturnType<typeof createStore> | undefined;

export function openStore() {
  return opening ??= openDatabaseAsync('spotr.db')
    .then(db => createStore(db, assets.migration, randomUUID, () => new Date().toISOString()))
    .catch(error => {
      opening = undefined;
      throw error;
    });
}
