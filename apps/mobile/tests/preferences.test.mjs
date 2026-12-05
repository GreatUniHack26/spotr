import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFinishOnboarding, canOpenWorkout, defaultPreferences, parsePreferences, resolveOnboardingStep } from '../src/ui/preferences.ts';

test('first run and corrupted preferences never bypass onboarding or opt into cloud voice', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), defaultPreferences);
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { ...defaultPreferences, onboarded: true, feedbackEnabled: false, weightUnit: 'lb', hapticsEnabled: false, deviceVoiceIdentifier: 'com.apple.voice.en-GB.test', activated: true, restSeconds: 60 };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { ...defaultPreferences, onboarded: true });
  assert.equal(parsePreferences('{"restSeconds":-1}').restSeconds, 90);
});

test('native activation cannot be skipped by navigating directly to the expanded setup', () => {
  const legacy = parsePreferences('{"onboarded":true,"activated":"true"}');
  assert.equal(canFinishOnboarding(null, true), false);
  assert.equal(canFinishOnboarding(legacy, true), false);
  assert.equal(canOpenWorkout(legacy, true), false);
  assert.deepEqual(resolveOnboardingStep('9', legacy, true), { step: 2, lastStep: 9, setupStep: 2, activationStep: true });
  const activated = parsePreferences('{"activated":true}');
  assert.equal(canFinishOnboarding(activated, true), true);
  assert.equal(canOpenWorkout(activated, true), false);
  assert.deepEqual(resolveOnboardingStep('3', activated, true), { step: 3, lastStep: 9, setupStep: 2, activationStep: false });
  assert.deepEqual(resolveOnboardingStep('9', activated, true), { step: 9, lastStep: 9, setupStep: 8, activationStep: false });
  assert.equal(canOpenWorkout({ ...activated, onboarded: true }, true), true);
  assert.equal(canOpenWorkout(legacy, false), true);
  assert.deepEqual(resolveOnboardingStep('8', legacy, false), { step: 8, lastStep: 8, setupStep: 8, activationStep: false });
});

test('old preferences migrate safely and malformed device voice identifiers use system default', () => {
  assert.deepEqual(parsePreferences('{"onboarded":true,"feedbackEnabled":false,"weightUnit":"lb"}'), { ...defaultPreferences, onboarded: true, feedbackEnabled: false, weightUnit: 'lb' });
  for (const deviceVoiceIdentifier of [null, 1, {}, '', '   ', 'v'.repeat(513)]) {
    assert.equal(parsePreferences(JSON.stringify({ deviceVoiceIdentifier })).deviceVoiceIdentifier, null);
  }
});
