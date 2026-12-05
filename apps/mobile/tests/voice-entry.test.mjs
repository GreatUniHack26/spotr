import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultExerciseCatalogue, parseCommandResult } from '@spotr/domain';
import { continuousVoiceEntry, singleCommandTranscript } from '../src/ui/voiceEntry.ts';
import { afterWakePhrase } from '../src/voice/wake.ts';

const prepare = (result, phrase) => singleCommandTranscript(result, phrase,
  !!parseCommandResult(result, defaultExerciseCatalogue, 'kg'));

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
  const prepared = prepare(spoken, 'hey spotr');
  assert.equal(prepared.text, 'start bench press');
  assert.equal(prepared.words[0].text, 'start');
  assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.kind, 'start');
  const bare = { text: 'start bench press' };
  assert.equal(prepare(bare, 'hey spotr'), bare);
  assert.equal(prepare(spoken, 'hey coach'), spoken);
});
test('exercise-name wake phrases never strip a valid bare exercise command', () => {
  const bench = parseCommandResult({ text: 'start bench press' }, defaultExerciseCatalogue, 'kg').intent.exercise;
  for (const text of ['log bench press 5 reps', 'bench press 50 kg 5 reps', 'start bench press']) {
    const spoken = { text };
    const prepared = prepare(spoken, 'bench press');
    assert.equal(prepared, spoken);
    assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.exercise.id, bench.id);
  }
});
test('single-command wake prefixes must be leading and contain a following message', () => {
  const interior = { text: 'noise hey coach start bench press' };
  assert.equal(prepare(interior, 'hey coach'), interior);
  assert.equal(afterWakePhrase(interior, 'hey coach').text, 'start bench press');
  assert.equal(prepare({ text: 'Hey, coach! start bench press' }, 'hey coach').text, 'start bench press');
  const yes = { text: 'yes' };
  assert.equal(prepare(yes, 'yes'), yes);
});
