import assert from 'node:assert/strict';
import { defaultCloudVoiceId } from '../src/ui/assistantVoices.ts';
import { test } from 'node:test';
import { canFinishOnboarding, canOpenWorkout, defaultPreferences, parsePreferences, resolveOnboardingStep, shouldRequireActivation } from '../src/ui/preferences.ts';

test('cloud voice choice persists locally while invalid and missing choices use the default', () => {
  assert.equal(parsePreferences(JSON.stringify({ cloudVoiceId: defaultCloudVoiceId })).cloudVoiceId, defaultCloudVoiceId);
  assert.equal(parsePreferences(JSON.stringify({ cloudVoiceId: 'unknown' })).cloudVoiceId, null);
  assert.equal(parsePreferences('{}').cloudVoiceId, null);
});

test('first run and corrupted preferences never bypass onboarding or opt into cloud voice', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), defaultPreferences);
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { ...defaultPreferences, onboarded: true, feedbackEnabled: false, weightUnit: 'lb', hapticsEnabled: false, deviceVoiceIdentifier: 'com.apple.voice.en-GB.test', activated: true };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { ...defaultPreferences, onboarded: true });
  assert.deepEqual(parsePreferences(JSON.stringify({ ...preferences, restSeconds: 60 })), preferences);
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

test('an iOS build without an activation endpoint skips the gate but still requires setup', () => {
  const firstRun = parsePreferences(null);
  for (const url of [undefined, '', ' \t ']) {
    const required = shouldRequireActivation('ios', url);
    assert.equal(required, false);
    assert.equal(canFinishOnboarding(null, required), false);
    assert.equal(canFinishOnboarding(firstRun, required), true);
    assert.equal(canOpenWorkout(firstRun, required), false);
    assert.equal(canOpenWorkout({ ...firstRun, onboarded: true }, required), true);
    for (let step = 1; step <= 8; step++) {
      assert.deepEqual(resolveOnboardingStep(String(step), firstRun, required), {
        step, lastStep: 8, setupStep: step, activationStep: false,
      });
    }
  }
  assert.equal(shouldRequireActivation('ios', ' https://spotr.example '), true);
  assert.equal(shouldRequireActivation('web', 'https://spotr.example'), false);
});
