import assert from 'node:assert/strict';
import test from 'node:test';
import { questionText, workoutContext } from '../src/voice/understand.ts';

const done = (id, reps, kg) => ({ record: { id, block_id: 'b1', status: 'completed', targets: [], actual: [
  { code: 'reps', value: reps, unit: 'rep' }, { code: 'weight', value: kg, unit: 'kg' }] } });
const block = { id: 'b1', exercise_id: 'bench', exercise_name: 'Barbell Bench Press - Medium Grip' };

test('Claude gets the whole workout: every exercise with its sets, the active one, the last set', () => {
  const state = { workout: { name: 'Push' }, blocks: [block], activeBlock: block,
    sets: [done('s1', 8, 80), done('s2', 6, 85), { record: { id: 's3', block_id: 'b1', status: 'planned', targets: [], actual: [] } }] };
  assert.deepEqual(workoutContext(state, 'kg', 'How many reps?'), {
    unit: 'kg', workoutName: 'Push', activeExercise: 'Barbell Bench Press',
    exercises: ['Barbell Bench Press: 80kg x8, 85kg x6 (1 planned left)'], lastSet: '85kg x6', awaiting: 'How many reps?',
  });
  assert.deepEqual(workoutContext(null, 'lb', null), { unit: 'lb', workoutName: null, activeExercise: null, exercises: [], lastSet: null, awaiting: null });
  assert.equal(questionText({ question: 'sets_done', exercise: 'Bench Press' }), 'how many sets did i do on Bench Press');
});
