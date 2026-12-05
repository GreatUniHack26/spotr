import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultExerciseCatalogue, parseCommandResult } from '@spotr/domain';
import { continuousVoiceEntry, singleCommandTranscript } from '../src/ui/voiceEntry.ts';

test('Android without continuous capture retains single-command voice even when hands-free is preferred', () => {
  assert.equal(continuousVoiceEntry(true, 'android', false), false);
  assert.equal(continuousVoiceEntry(true, 'android', true), true);
});
test('iOS and browser retain local hands-free without requiring cloud access', () => {
  assert.equal(continuousVoiceEntry(true, 'ios', false), true);
  assert.equal(continuousVoiceEntry(true, 'web', false), true);
  assert.equal(continuousVoiceEntry(false, 'ios', true), false);
});

test('single-command fallback parses a configured wake prefix and preserves bare speech', () => {
  const spoken = { text: 'hey spotr start bench press', words: [{ text: 'hey', start: 0, end: 0.1 }, { text: 'spotr', start: 0.1, end: 0.3 }, { text: 'start', start: 0.4, end: 0.6 }, { text: 'bench', start: 0.7, end: 0.8 }, { text: 'press', start: 0.8, end: 1 }] };
  assert.equal(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg'), null);
  const prepared = singleCommandTranscript(spoken, 'hey spotr');
  assert.equal(prepared.text, 'start bench press');
  assert.equal(prepared.words[0].text, 'start');
  assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.kind, 'start');
  const bare = { text: 'start bench press' };
  assert.equal(singleCommandTranscript(bare, 'hey spotr'), bare);
  assert.equal(singleCommandTranscript(spoken, 'hey coach'), spoken);
});
