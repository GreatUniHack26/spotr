import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFinishOnboarding, canOpenWorkout, parsePreferences, resolveOnboardingStep } from '../src/ui/preferences.ts';

test('first run and corrupted preferences never bypass onboarding or opt into cloud voice', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), { onboarded: false, feedbackEnabled: true, activated: false });
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { onboarded: true, feedbackEnabled: false, activated: true };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { onboarded: true, feedbackEnabled: true, activated: false });
});

test('iOS blocks direct navigation and finishing until server activation is saved', () => {
  const legacy = parsePreferences('{"onboarded":true,"activated":"true"}');
  assert.equal(canFinishOnboarding(null, true), false);
  assert.equal(canFinishOnboarding(legacy, true), false);
  assert.equal(canOpenWorkout(legacy, true), false);
  assert.deepEqual(resolveOnboardingStep('4', legacy, true), { step: 2, lastStep: 4 });

  const activated = parsePreferences('{"activated":true}');
  assert.equal(canFinishOnboarding(activated, true), true);
  assert.equal(canOpenWorkout(activated, true), false);
  assert.deepEqual(resolveOnboardingStep('4', activated, true), { step: 4, lastStep: 4 });
  assert.equal(canOpenWorkout({ ...activated, onboarded: true }, true), true);

  assert.equal(canOpenWorkout(legacy, false), true);
  assert.deepEqual(resolveOnboardingStep('3', legacy, false), { step: 3, lastStep: 3 });
});
