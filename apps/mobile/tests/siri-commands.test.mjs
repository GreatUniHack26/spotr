import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSiriCommand, siriReply, siriSetReply, siriSetText, siriStatusReply } from '../src/native/siriCommands.ts';

const now = Date.now();
const bench = { id: 'bench', exercise_name: 'Bench Press' };
const squat = { id: 'squat', exercise_name: 'Squat' };
const set = (reps, weight) => ({ record: { block_id: bench.id, status: 'completed', actual: [
  { code: 'reps', value: reps, unit: 'rep' },
  { code: 'weight', value: weight, unit: 'kg' },
] } });
const workout = {
  streamId: 'w', workout: { status: 'active', started_at: new Date(now - 60_000).toISOString() },
  archived: false, activeBlock: bench, blocks: [bench, squat], nextExercise: squat,
  sets: [set(5, 100)],
  timers: [{ block_id: bench.id, status: 'running', started_at: new Date(now).toISOString(), duration_seconds: 90 }],
};

test('parses only well-formed Siri commands', () => {
  assert.deepEqual(parseSiriCommand('{"id":"1","kind":"log","weight":100,"reps":5}'), { id: '1', kind: 'log', weight: 100, reps: 5 });
  assert.deepEqual(parseSiriCommand('{"id":"2","kind":"coach","question":"what next"}'), { id: '2', kind: 'coach', question: 'what next' });
  assert.equal(parseSiriCommand('{"id":"3","kind":"log","weight":"100","reps":5}'), null);
  assert.equal(parseSiriCommand('{"id":"4","kind":"delete"}'), null);
  assert.equal(parseSiriCommand('{"kind":"same"}'), null);
  assert.equal(parseSiriCommand('not json'), null);
});

test('builds parser text for spoken sets and rejects impossible values', () => {
  assert.equal(siriSetText(100, 5, 'kg'), '100 kg for 5');
  assert.equal(siriSetText(62.5, 8, 'lb'), '62.5 lb for 8');
  assert.equal(siriSetText(0, 12, 'kg'), '12 reps');
  assert.equal(siriSetText(100, 0, 'kg'), null);
  assert.equal(siriSetText(100, 2.5, 'kg'), null);
  assert.equal(siriSetText(-5, 5, 'kg'), null);
});

test('set replies read back the set and the next target', () => {
  assert.equal(siriSetReply(100, 5, 'kg', 'Bench Press', 'Aim for 102.5 kg × 5 reps.'),
    'Logged 100 kg for 5 on Bench Press. Aim for 102.5 kg × 5 reps.');
  assert.equal(siriSetReply(0, 12, 'kg', undefined, ''), 'Logged 12 reps.');
});

test('status covers exercise, sets, rest and next exercise', () => {
  assert.equal(siriStatusReply(workout, 'kg', 'Aim for 100 kg × 5 reps.', now),
    'Bench Press: 1 set done, last 5 × 100 kg. Rest 90 more seconds. Aim for 100 kg × 5 reps. Next up: Squat.');
  assert.match(siriStatusReply(null, 'kg', '', now), /No workout is running/);
  assert.match(siriStatusReply({ ...workout, activeBlock: undefined, nextExercise: undefined }, 'kg', '', now), /Switch exercise in Spotr/);
});

test('maps in-app statuses to Siri wording', () => {
  assert.equal(siriReply('Saved on this device.'), 'Saved.');
  assert.match(siriReply('Command not recognized. Try …'), /Open Spotr/);
  assert.match(siriReply('Check the command before it is saved.'), /confirm/);
  assert.equal(siriReply('Workout finished.'), 'Workout finished.');
});
