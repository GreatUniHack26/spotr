import { randomUUID } from 'expo-crypto';
import storage from 'expo-sqlite/kv-store';
import { createActivationDeviceIdLoader } from './activation';
import { parsePreferences, type Preferences } from './preferences';
import { parseSavedWorkingWeight, workingWeightKey, type SavedWorkingWeight } from './workingWeight';

const key = 'spotr.preferences.v1';
export const loadPreferences = async () => parsePreferences(await storage.getItem(key));
export const savePreferences = (value: Preferences) => storage.setItem(key, JSON.stringify(value));
export const loadWorkingWeight = async () => parseSavedWorkingWeight(await storage.getItem(workingWeightKey));
export const saveWorkingWeight = (value: SavedWorkingWeight | null) => storage.setItem(workingWeightKey, JSON.stringify(value));
export const getActivationDeviceId = createActivationDeviceIdLoader(storage, randomUUID);
