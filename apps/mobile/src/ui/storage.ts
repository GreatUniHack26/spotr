import { randomUUID } from 'expo-crypto';
import storage from 'expo-sqlite/kv-store';
import { createActivationDeviceIdLoader } from './activation';
import { parsePreferences, type Preferences } from './preferences';
import { parseProfileSettings, type ProfileSettings } from './profileSettings';

const key = 'spotr.preferences.v1';
const restKey = 'spotr.rest-timer.v1';
export const loadProfileSettings = async () => parseProfileSettings(await storage.getItem('spotr.profile.v1'));
export const saveProfileSettings = (value: ProfileSettings) => storage.setItem('spotr.profile.v1', JSON.stringify(value));
export const loadPreferences = async () => parsePreferences(await storage.getItem(key));
export const savePreferences = (value: Preferences) => storage.setItem(key, JSON.stringify(value));
export const loadRestDeadline = () => storage.getItem(restKey);
export const saveRestDeadline = (value: string | null) => value === null ? storage.removeItem(restKey) : storage.setItem(restKey, value);
export const getActivationDeviceId = createActivationDeviceIdLoader(storage, randomUUID);
