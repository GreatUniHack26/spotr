import { parsePreferences, type Preferences } from './preferences';

const key = 'spotr.preferences.v1';
export const loadPreferences = async () => parsePreferences(localStorage.getItem(key));
export const savePreferences = async (value: Preferences) => localStorage.setItem(key, JSON.stringify(value));
