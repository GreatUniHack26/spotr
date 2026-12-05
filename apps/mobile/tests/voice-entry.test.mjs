import assert from 'node:assert/strict';
import { test } from 'node:test';
import { continuousVoiceEntry } from '../src/ui/voiceEntry.ts';

test('Android without continuous capture retains single-command voice even when hands-free is preferred', () => {
  assert.equal(continuousVoiceEntry(true, 'android', false), false);
  assert.equal(continuousVoiceEntry(true, 'android', true), true);
});
test('iOS and browser retain local hands-free without requiring cloud access', () => {
  assert.equal(continuousVoiceEntry(true, 'ios', false), true);
  assert.equal(continuousVoiceEntry(true, 'web', false), true);
  assert.equal(continuousVoiceEntry(false, 'ios', true), false);
});
