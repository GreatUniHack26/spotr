import { parseOnboardingStep } from './preferences.ts';

type ProgressStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

/** Canonical setup stages exclude activation, so progress survives build-config changes. */
export function createOnboardingProgress(storage: ProgressStorage) {
  const key = 'spotr.onboarding-stage.v1';
  let pending = Promise.resolve();
  return {
    async load() {
      await pending;
      return parseOnboardingStep(await storage.getItem(key));
    },
    save(step: number) {
      const write = pending.then(() => storage.setItem(key, String(parseOnboardingStep(String(step)))));
      pending = write.catch(() => {});
      return write;
    },
  };
}
