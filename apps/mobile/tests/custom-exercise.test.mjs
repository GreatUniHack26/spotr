import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue } from '@spotr/domain';
import { customExercise, knownExercises, newExerciseName } from '../src/voice/customExercise.ts';

test('a spoken name Spotr does not know becomes a new exercise name', () => {
  assert.equal(newExerciseName('moon jumps'), 'Moon Jumps');
  assert.equal(newExerciseName('the cable woodchopper.'), 'Cable Woodchopper');
  for (const text of ['what', 'the workout', 'eight reps', 'um uh', 'a b c d e f', 'bench 80']) assert.equal(newExerciseName(text), null, text);
});

test('exercises created by voice are found again from the workout history', () => {
  const moon = customExercise('Moon Jumps', () => '11111111-1111-4111-8111-111111111111');
  assert.equal(moon.category, 'strength');
  const events = [{ event_type: 'command', payload: { operations: [{ op: 'block.put', block: {
    id: 'b', exercise_id: moon.id, exercise_name: moon.name, category: 'strength', position: 0, group_id: null, notes: '' } }] } }];
  const known = knownExercises(defaultExerciseCatalogue, events);
  assert.equal(known.length, defaultExerciseCatalogue.length + 1);
  assert.deepEqual(known.at(-1), { id: moon.id, name: 'Moon Jumps', category: 'strength', aliases: [] });
  assert.equal(knownExercises(defaultExerciseCatalogue, []), defaultExerciseCatalogue);
});

test('the same exercise said three ways is one exercise', async () => {
  const { sameName, closestExercise } = await import('../src/voice/customExercise.ts');
  assert.ok(sameName('Pull-Ups', 'Pullups'));
  assert.ok(sameName('Weighted Pull-up', 'pull ups'));
  assert.ok(!sameName('Pull-Ups', 'Push-Ups'));
  assert.equal(closestExercise('T Bar Rows', [{ id: 't', name: 'T-Bar Row', category: 'strength', aliases: [] }])?.id, 't');
});
