import { createActivationDeviceIdLoader } from './activation';
import { parsePreferences, type Preferences } from './preferences';
import { createOnboardingProgress } from './onboardingProgress';

const key = 'spotr.preferences.v1';
const restKey = 'spotr.rest-timer.v1';
const progress = createOnboardingProgress({
  getItem: async name => localStorage.getItem(name),
  setItem: async (name, value) => localStorage.setItem(name, value),
});
export const loadOnboardingStep = progress.load;
export const saveOnboardingStep = progress.save;
export const loadPreferences = async () => parsePreferences(localStorage.getItem(key));
export const savePreferences = async (value: Preferences) => localStorage.setItem(key, JSON.stringify(value));
export const loadRestDeadline = async () => localStorage.getItem(restKey);
export const saveRestDeadline = async (value: string | null) => value === null ? localStorage.removeItem(restKey) : localStorage.setItem(restKey, value);
export const getActivationDeviceId = createActivationDeviceIdLoader({
  getItem: async name => localStorage.getItem(name),
  setItem: async (name, value) => localStorage.setItem(name, value),
}, () => globalThis.crypto.randomUUID());
