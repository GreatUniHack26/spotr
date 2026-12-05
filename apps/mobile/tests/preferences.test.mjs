import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultCloudVoiceId } from '@spotr/domain';
import { canFinishOnboarding, canOpenWorkout, parsePreferences, resolveOnboardingStep, shouldRequireActivation } from '../src/ui/preferences.ts';

test('first run and corrupted preferences never bypass onboarding and default voice features on', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), { onboarded: false, feedbackEnabled: true, weightUnit: 'kg', activated: false, cloudVoiceId: null, cloud: true });
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { onboarded: true, feedbackEnabled: false, weightUnit: 'lb', activated: true, cloudVoiceId: defaultCloudVoiceId, cloud: false };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { onboarded: true, feedbackEnabled: true, weightUnit: 'kg', activated: false, cloudVoiceId: null, cloud: true });
  assert.equal(parsePreferences('{"cloudVoiceId":"unknown"}').cloudVoiceId, null);
  // Old saved settings (rest seconds, the hands-free toggle) are dropped.
  assert.deepEqual(parsePreferences(JSON.stringify({ ...preferences, restSeconds: 60, handsFree: false })), preferences);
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

test('an iOS build without an activation endpoint skips the gate but still requires setup', () => {
  const firstRun = parsePreferences(null);
  for (const url of [undefined, '', ' \t ']) {
    const required = shouldRequireActivation('ios', url);
    assert.equal(required, false);
    assert.equal(canFinishOnboarding(null, required), false);
    assert.equal(canFinishOnboarding(firstRun, required), true);
    assert.equal(canOpenWorkout(firstRun, required), false);
    assert.equal(canOpenWorkout({ ...firstRun, onboarded: true }, required), true);
    for (let step = 1; step <= 6; step++) {
      assert.deepEqual(resolveOnboardingStep(String(step), firstRun, required), {
        step, lastStep: 6, setupStep: step, activationStep: false,
      });
    }
  }
  assert.equal(shouldRequireActivation('ios', ' https://spotr.example '), true);
  assert.equal(shouldRequireActivation('web', 'https://spotr.example'), false);
});
