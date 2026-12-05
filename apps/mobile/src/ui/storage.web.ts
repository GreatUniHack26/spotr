import { createActivationDeviceIdLoader } from './activation';
import { parsePreferences, type Preferences } from './preferences';
import { parseSavedWorkingWeight, workingWeightKey, type SavedWorkingWeight } from './workingWeight';

const key = 'spotr.preferences.v1';
export const loadPreferences = async () => parsePreferences(localStorage.getItem(key));
export const savePreferences = async (value: Preferences) => localStorage.setItem(key, JSON.stringify(value));
export const loadWorkingWeight = async () => parseSavedWorkingWeight(localStorage.getItem(workingWeightKey));
export const saveWorkingWeight = async (value: SavedWorkingWeight | null) => localStorage.setItem(workingWeightKey, JSON.stringify(value));
export const getActivationDeviceId = createActivationDeviceIdLoader({
  getItem: async name => localStorage.getItem(name),
  setItem: async (name, value) => localStorage.setItem(name, value),
}, () => globalThis.crypto.randomUUID());
