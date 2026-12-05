import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalise, parseCommand } from '../src/lib/parse-command.ts';

test('spelled-out numbers become digits', () => {
  assert.deepEqual(normalise('eighty five kilos'), ['85', 'kilos']);
  assert.deepEqual(normalise('a hundred and twenty pounds'), ['120', 'pounds']);
  assert.deepEqual(normalise('twenty two and a half kg'), ['22.5', 'kg']);
  assert.deepEqual(normalise('100kg'), ['100', 'kg']);
});

test('full set', () => {
  assert.deepEqual(parseCommand('Bench press, eighty kilos, eight reps'), {
    kind: 'set', exercise: 'Bench press', weight: 80, unit: 'kg', reps: 8,
  });
  assert.deepEqual(parseCommand('squat a hundred kilos for five'), {
    kind: 'set', exercise: 'Squat', weight: 100, unit: 'kg', reps: 5,
  });
  assert.deepEqual(parseCommand('deadlift 140 kg x 3'), {
    kind: 'set', exercise: 'Deadlift', weight: 140, unit: 'kg', reps: 3,
  });
});

test('bare numbers read as weight then reps', () => {
  const c = parseCommand('eighty, eight');
  assert.equal(c.kind, 'set');
  assert.equal(c.weight, 80);
  assert.equal(c.reps, 8);
});

test('weight without reps leaves reps empty so the UI can ask', () => {
  const c = parseCommand('bench eighty kilos');
  assert.equal(c.kind, 'set');
  assert.equal(c.reps, null);
});

test('matches the app grammar phrasings', () => {
  assert.deepEqual(parseCommand('start bench press'), { kind: 'start', exercise: 'Bench press' });
  assert.deepEqual(parseCommand('hey spotr, sixty kilos for eight'), {
    kind: 'set', exercise: null, weight: 60, unit: 'kg', reps: 8,
  });
  assert.deepEqual(parseCommand('that was 7 reps'), { kind: 'edit', weight: null, reps: 7 });
  assert.deepEqual(parseCommand('undo'), { kind: 'undo' });
});

test('commands', () => {
  assert.deepEqual(parseCommand('same again'), { kind: 'repeat' });
  assert.deepEqual(parseCommand('undo that'), { kind: 'undo' });
  assert.deepEqual(parseCommand('start rest, two minutes'), { kind: 'rest', seconds: 120 });
  assert.deepEqual(parseCommand('rest ninety seconds'), { kind: 'rest', seconds: 90 });
  assert.deepEqual(parseCommand('actually, make that eighty five'), { kind: 'edit', weight: 85, reps: null });
  assert.deepEqual(parseCommand('yes'), { kind: 'confirm', yes: true });
  assert.deepEqual(parseCommand('what is the weather'), { kind: 'unknown' });
});
