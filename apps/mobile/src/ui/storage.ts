import storage from 'expo-sqlite/kv-store';
import { parsePreferences, type Preferences } from './preferences';

const key = 'spotr.preferences.v1';
export const loadPreferences = async () => parsePreferences(await storage.getItem(key));
export const savePreferences = (value: Preferences) => storage.setItem(key, JSON.stringify(value));
