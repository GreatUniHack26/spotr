import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue as catalogue } from '@spotr/domain';
import { draftCommand, fillDraft, nextSlot, weightWithoutReps } from '../src/voice/missingSet.ts';

const bench = catalogue.find(exercise => exercise.name === 'Barbell Bench Press - Medium Grip');
const active = { exercise_id: bench.id, category: 'strength' };

test('a weight without reps asks for the reps', () => {
  const draft = weightWithoutReps('bench press 100 kilos', catalogue, 'kg');
  assert.deepEqual(draft, { weight: { value: 100, unit: 'kg' }, exercise: bench });
  assert.equal(nextSlot(draft, { active, knownWeight: false }), 'reps');
  assert.deepEqual(weightWithoutReps('one hundred kilos', catalogue, 'kg'), { weight: { value: 100, unit: 'kg' } });
  assert.equal(weightWithoutReps('100 for 8', catalogue, 'kg'), null);
  assert.equal(weightWithoutReps('blorp 100 kilos', catalogue, 'kg'), null);
});

test('reps without a weight ask for the weight only when it is not known', () => {
  assert.equal(nextSlot({ reps: 8 }, { active, knownWeight: false }), 'weight');
  assert.equal(nextSlot({ reps: 8 }, { active, knownWeight: true }), null);
  assert.equal(nextSlot({ reps: 8, weight: null }, { active, knownWeight: false }), null);
  assert.equal(nextSlot({ reps: 8 }, { active: { exercise_id: 'x', category: 'cardio' }, knownWeight: false }), null);
});

test('reps with nothing started ask which exercise', () => {
  assert.equal(nextSlot({ reps: 8 }, { knownWeight: false }), 'exercise');
  assert.equal(nextSlot({ reps: 8, exercise: bench }, { knownWeight: false }), 'weight');
});

test('answers fill the asked piece and anything else falls through', () => {
  const at = Date.now();
  assert.equal(fillDraft({ asking: 'reps', at }, 'eight', catalogue, 'kg').reps, 8);
  assert.equal(fillDraft({ asking: 'reps', at }, 'bench press', catalogue, 'kg'), null);
  assert.deepEqual(fillDraft({ asking: 'weight', at }, '60', catalogue, 'kg').weight, { value: 60, unit: 'kg' });
  assert.deepEqual(fillDraft({ asking: 'weight', at }, '135 pounds', catalogue, 'kg').weight, { value: 135, unit: 'lb' });
  assert.equal(fillDraft({ asking: 'weight', at }, 'bodyweight', catalogue, 'kg').weight, null);
  assert.equal(fillDraft({ asking: 'exercise', at }, 'bench press', catalogue, 'kg').exercise, bench);
  assert.equal(fillDraft({ asking: 'exercise', at }, 'what time is it', catalogue, 'kg'), null);
});

test('a complete draft becomes a log command', () => {
  assert.deepEqual(draftCommand({ asking: 'weight', at: 0, exercise: bench, reps: 8, weight: { value: 60, unit: 'kg' } }).intent,
    { kind: 'log', exercise: bench, metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } });
  assert.deepEqual(draftCommand({ asking: 'weight', at: 0, reps: 12, weight: null }).intent, { kind: 'log', metrics: { reps: 12 } });
});
