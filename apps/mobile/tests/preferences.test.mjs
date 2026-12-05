import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFinishOnboarding, canOpenWorkout, parsePreferences, resolveOnboardingStep } from '../src/ui/preferences.ts';

test('first run and corrupted preferences never bypass onboarding or opt into cloud voice', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), { onboarded: false, feedbackEnabled: true, weightUnit: 'kg', activated: false, restSeconds: 90 });
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { onboarded: true, feedbackEnabled: false, weightUnit: 'lb', activated: true, restSeconds: 120 };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { onboarded: true, feedbackEnabled: true, weightUnit: 'kg', activated: false, restSeconds: 90 });
});

test('stored rest settings resolve only supported defaults', () => {
  assert.equal(parsePreferences('{"restSeconds":60}').restSeconds, 60);
  assert.equal(parsePreferences('{"restSeconds":600}').restSeconds, 90);
});

test('iOS blocks direct navigation and finishing until server activation is saved', () => {
  const legacy = parsePreferences('{"onboarded":true,"activated":"true"}');
  assert.equal(canFinishOnboarding(null, true), false);
  assert.equal(canFinishOnboarding(legacy, true), false);
  assert.equal(canOpenWorkout(legacy, true), false);
  assert.deepEqual(resolveOnboardingStep('7', legacy, true), { step: 2, lastStep: 7, setupStep: 2, activationStep: true });

  const activated = parsePreferences('{"activated":true}');
  assert.equal(canFinishOnboarding(activated, true), true);
  assert.equal(canOpenWorkout(activated, true), false);
  assert.deepEqual(resolveOnboardingStep('3', activated, true), { step: 3, lastStep: 7, setupStep: 2, activationStep: false });
  assert.deepEqual(resolveOnboardingStep('7', activated, true), { step: 7, lastStep: 7, setupStep: 6, activationStep: false });
  assert.equal(canOpenWorkout({ ...activated, onboarded: true }, true), true);

  assert.equal(canOpenWorkout(legacy, false), true);
  assert.deepEqual(resolveOnboardingStep('6', legacy, false), { step: 6, lastStep: 6, setupStep: 6, activationStep: false });
});
