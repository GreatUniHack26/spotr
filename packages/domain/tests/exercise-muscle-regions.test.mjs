import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue } from '../src/exercises.ts';
import { exerciseMuscleRegions } from '../src/exerciseMuscleRegions.ts';

function regionsFor(name) {
  const exercise = defaultExerciseCatalogue.find(candidate => candidate.name === name);
  assert.ok(exercise, name);
  return exerciseMuscleRegions(exercise.id);
}

test('front and back muscle regions keep primary and secondary groups separate', () => {
  assert.deepEqual(regionsFor('Barbell Bench Press - Medium Grip'), [['chest'], ['deltoids', 'triceps']]);
  assert.deepEqual(regionsFor('Smith Machine Bench Press'), [['chest'], ['deltoids', 'triceps']]);
  const [primary, secondary] = regionsFor('Barbell Deadlift');
  assert.deepEqual(primary, ['lower-back']);
  assert.ok(secondary.includes('hamstring'));
  for (const { id } of defaultExerciseCatalogue) {
    const [main, supporting] = exerciseMuscleRegions(id);
    assert.ok(supporting.every(region => !main.includes(region)), id);
  }
});

test('untagged catalogue and custom exercises use a neutral muscle map', () => {
  assert.deepEqual(regionsFor('Running (Outdoor)'), [[], []]);
  assert.deepEqual(exerciseMuscleRegions('custom-press'), [[], []]);
});
