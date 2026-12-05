import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue as catalogue } from '@spotr/domain';
import { workoutAnswer } from '../src/voice/questions.ts';

const bench = catalogue.find(exercise => exercise.name === 'Barbell Bench Press - Medium Grip');
const set = (id, status, reps, kg) => ({ record: { id, block_id: 'b1', status, targets: [], actual: status === 'completed' ? [
  { code: 'reps', value: reps, unit: 'rep' }, { code: 'weight', value: kg, unit: 'kg' }] : [] } });
const block = { id: 'b1', exercise_id: bench.id, exercise_name: bench.name };
const state = { blocks: [block], activeBlock: block, sets: [set('s1', 'completed', 8, 80), set('s2', 'completed', 6, 85), set('s3', 'planned')] };

test('questions about the workout get short spoken answers', () => {
  assert.equal(workoutAnswer('how many sets did I do till now on bench press', state, catalogue), 'Two sets of Barbell Bench Press.');
  assert.equal(workoutAnswer('How many bench press sets did I do', state, catalogue), 'Two sets of Barbell Bench Press.');
  assert.equal(workoutAnswer('how many sets left', state, catalogue), 'One set left.');
  assert.equal(workoutAnswer('what was my last set', state, catalogue), '85 kilos for 6.');
  assert.equal(workoutAnswer('how many sets of squats', state, catalogue), 'No Barbell Squat sets yet.');
  assert.equal(workoutAnswer('bench 80 for 8', state, catalogue), null);
});

test('visits to the same exercise count together, and the whole workout can be summed up', async () => {
  const { workoutSummary } = await import('../src/voice/questions.ts');
  const pull1 = { id: 'p1', exercise_id: 'pull', exercise_name: 'Weighted Pull-up' };
  const row = { id: 'r1', exercise_id: 'row', exercise_name: 'T-Bar Row' };
  const pull2 = { id: 'p2', exercise_id: 'pull', exercise_name: 'Weighted Pull-up' };
  const made = (id, block) => ({ record: { id, block_id: block, status: 'completed', targets: [], actual: [{ code: 'reps', value: 8, unit: 'rep' }] } });
  const state = { blocks: [pull1, row, pull2], activeBlock: pull2, sets: [made('a', 'p1'), made('b', 'r1'), made('c', 'p2')] };
  assert.equal(workoutAnswer('how many sets did i do', state, catalogue), 'Two sets of Weighted Pull-up.');
  assert.equal(workoutSummary(state), 'Weighted Pull-up: two sets. T-Bar Row: one set.');
  assert.equal(workoutAnswer("what's my workout at this point", state, catalogue), 'Weighted Pull-up: two sets. T-Bar Row: one set.');
});
