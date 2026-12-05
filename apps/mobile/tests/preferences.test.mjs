import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPreferences, parsePreferences } from '../src/ui/preferences.ts';

test('first run and corrupted preferences never bypass onboarding or opt into cloud voice', () => {
  for (const value of [null, 'invalid', 'null', '[]', '42', '{"onboarded":"true"}']) {
    assert.deepEqual(parsePreferences(value), defaultPreferences);
  }
});

test('completed onboarding and muted feedback survive serialization', () => {
  const preferences = { ...defaultPreferences, onboarded: true, feedbackEnabled: false, weightUnit: 'lb', hapticsEnabled: false, deviceVoiceIdentifier: 'com.apple.voice.en-GB.test' };
  assert.deepEqual(parsePreferences(JSON.stringify(preferences)), preferences);
  assert.deepEqual(parsePreferences('{"onboarded":true}'), { ...defaultPreferences, onboarded: true });
});

test('old preferences migrate safely and malformed device voice identifiers use system default', () => {
  assert.deepEqual(parsePreferences('{"onboarded":true,"feedbackEnabled":false,"weightUnit":"lb"}'), { ...defaultPreferences, onboarded: true, feedbackEnabled: false, weightUnit: 'lb' });
  for (const deviceVoiceIdentifier of [null, 1, {}, '', '   ', 'v'.repeat(513)]) {
    assert.equal(parsePreferences(JSON.stringify({ deviceVoiceIdentifier })).deviceVoiceIdentifier, null);
  }
});
