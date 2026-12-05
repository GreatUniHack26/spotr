import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultExerciseCatalogue, parseCommandResult } from '@spotr/domain';
import { continuousVoiceEntry, singleCommandTranscript } from '../src/ui/voiceEntry.ts';
import { afterWakePhrase } from '../src/voice/wake.ts';

const prepare = (result, phrase, previous, catalogue = defaultExerciseCatalogue) => singleCommandTranscript(result, phrase,
  candidate => parseCommandResult(candidate, catalogue, 'kg', previous));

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
  const interior = { text: 'okay hey coach start bench press' };
  assert.equal(prepare(interior, 'hey coach'), interior);
  assert.equal(afterWakePhrase(interior, 'hey coach').text, 'start bench press');
  assert.equal(prepare({ text: 'Hey, coach! start bench press' }, 'hey coach').text, 'start bench press');
  const yes = { text: 'yes' };
  assert.equal(prepare(yes, 'yes'), yes);
});

test('a wake-prefixed correction is not mistaken for a valid multi-set bare command', () => {
  const prior = { reps: 8, weight: { value: 60, unit: 'kg' } };
  const spoken = { text: 'hey spotr, actually six reps' };
  assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
  const prepared = prepare(spoken, 'hey spotr', prior);
  assert.equal(prepared.text, 'actually six reps');
  assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent,
    { kind: 'correct', metrics: { reps: 6 } });
});

test('weight-bearing wake prefixes never become metrics for the spoken set', () => {
  for (const command of ['8 reps', 'squat 8 reps']) {
    const spoken = { text: `lift 20kg ${command}` };
    const bare = parseCommandResult(spoken, defaultExerciseCatalogue, 'kg');
    assert.deepEqual(bare.intent.metrics.weight, { value: 20, unit: 'kg' });
    const prepared = prepare(spoken, 'lift 20kg');
    assert.equal(prepared.text, command);
    assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.metrics.weight, undefined);
  }
});

test('a prefixed explicit correction wins over a generic bare log without losing word confidence', () => {
  const text = 'hey spotr that was 8 reps';
  const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 99 })) };
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  assert.equal(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior).intent.kind, 'log');
  const prepared = prepare(spoken, 'hey spotr', prior);
  assert.equal(prepared.text, 'that was 8 reps');
  assert.deepEqual(prepared.words, spoken.words.slice(2));
  const parsed = parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior);
  assert.deepEqual(parsed.intent, { kind: 'correct', metrics: { reps: 8 } });
  assert.equal(parsed.confidence.reps, 99);
});

test('a wake phrase cannot remove a bare correction action or ambiguous exercise reference', () => {
  const correction = { text: 'actually six reps' };
  assert.equal(prepare(correction, 'actually', { reps: 8 }), correction);
  const catalogue = ['Alpha', 'Beta'].map(id => ({ id, name: `${id} Press`, category: 'strength', aliases: ['press'] }));
  const spoken = { text: 'press 50 kg 5 reps' };
  assert.equal(parseCommandResult(spoken, catalogue).options.length, 2);
  assert.equal(prepare(spoken, 'press', undefined, catalogue), spoken);
  const weightedPrefix = { text: 'lift 20kg press 8 reps' };
  assert.equal(parseCommandResult(weightedPrefix, catalogue).options.length, 2);
  assert.equal(prepare(weightedPrefix, 'lift 20kg', undefined, catalogue).text, 'press 8 reps');
});
