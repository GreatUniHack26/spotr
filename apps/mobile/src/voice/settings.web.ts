const key = 'spotr.wakePhrase';
export const loadWakePhrase = async () => localStorage.getItem(key);
export const saveWakePhrase = async (value: string) => localStorage.setItem(key, value);
