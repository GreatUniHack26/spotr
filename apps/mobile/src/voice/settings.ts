import storage from 'expo-sqlite/kv-store';

const key = 'spotr.wakePhrase';
export const loadWakePhrase = () => storage.getItem(key);
export const saveWakePhrase = (value: string) => storage.setItem(key, value);
