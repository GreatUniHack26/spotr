import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOnboardingProgress } from '../src/ui/onboardingProgress.ts';
import { defaultPreferences, parseOnboardingStep, resolveOnboardingStep } from '../src/ui/preferences.ts';

test('a cold launch resumes the permission stage without bypassing activation', async () => {
  const values = new Map();
  const storage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); } };
  await createOnboardingProgress(storage).save(4);
  const restored = await createOnboardingProgress(storage).load();
  assert.equal(restored, 4);
  assert.deepEqual(resolveOnboardingStep(undefined, defaultPreferences, false, restored), { step: 4, lastStep: 8, setupStep: 4, activationStep: false });
  assert.deepEqual(resolveOnboardingStep(undefined, defaultPreferences, true, restored), { step: 2, lastStep: 9, setupStep: 2, activationStep: true });
  const activated = { ...defaultPreferences, activated: true };
  assert.deepEqual(resolveOnboardingStep(undefined, activated, true, restored), { step: 5, lastStep: 9, setupStep: 4, activationStep: false });
  assert.equal(resolveOnboardingStep('1', activated, true, restored).step, 1);
  assert.equal(resolveOnboardingStep(undefined, { ...activated, onboarded: true }, true, restored).step, 1);
});

test('rapid progress writes stay ordered independently of preferences', async () => {
  const values = new Map([['spotr.preferences.v1', 'unchanged']]);
  let release;
  const firstWrite = new Promise(resolve => { release = resolve; });
  const progress = createOnboardingProgress({
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => { if (value === '4') await firstWrite; values.set(key, value); },
  });
  const fourth = progress.save(4);
  const fifth = progress.save(5);
  release();
  await Promise.all([fourth, fifth]);
  assert.equal(await progress.load(), 5);
  assert.equal(values.get('spotr.preferences.v1'), 'unchanged');
  await progress.save(1);
  assert.equal(await progress.load(), 1);
});

test('corrupt progress starts safely at the introduction', () => {
  for (const value of [null, '', 'bad', '0', '9', '-1', '2.5', 'NaN']) assert.equal(parseOnboardingStep(value), 1);
  for (let step = 1; step <= 8; step++) assert.equal(parseOnboardingStep(String(step)), step);
});
