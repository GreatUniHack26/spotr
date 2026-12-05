import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePreferences } from '../src/ui/preferences.ts';

test('preferences preserve the selected on-device voice identifier', () => {
  assert.equal(parsePreferences('{"voiceIdentifier":"installed-voice"}').voiceIdentifier, 'installed-voice');
  assert.equal(parsePreferences('{"voiceIdentifier":42}').voiceIdentifier, undefined);
});

test('first run and corrupted preferences never bypass onboarding or opt into cloud voice', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), { onboarded: false, feedbackEnabled: true, weightUnit: 'kg' });
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { onboarded: true, feedbackEnabled: false, weightUnit: 'lb' };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { onboarded: true, feedbackEnabled: true, weightUnit: 'kg' });
});
