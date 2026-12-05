import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue } from '@spotr/domain';
import { resolveLoggedExercise, searchExercises } from '@spotr/domain/exerciseLookup';

test('resolves common aliases and exact exercise variants without fuzzy substitutions', () => {
  for (const [text, name] of [
    ['Log 8 reps of bench press at 60 kg', 'Barbell Bench Press - Medium Grip'],
    ['I did Incline Bench Press at sixty kilograms for eight reps', 'Barbell Incline Bench Press - Medium Grip'],
    ['Log 40kg for 10 reps on leg press', 'Leg Press'],
    ['Log 8 reps of bench press on a Smith machine', 'Smith Machine Bench Press'],
  ]) {
    const result = resolveLoggedExercise(text);
    assert.equal(result?.kind, 'known', text);
    assert.equal(result.exercise.name, name, text);
  }
  assert.deepEqual(resolveLoggedExercise('Log Orion Push-Up for 10 reps'), { kind: 'unknown', name: 'Orion Push-Up' });
});

test('resolves saved custom names and asks for disambiguation on shared aliases', () => {
  const custom = { id: 'custom', name: 'Orion Push-Up', category: 'other', aliases: [] };
  assert.deepEqual(resolveLoggedExercise('Record ten reps of orion push up.', [custom]), { kind: 'known', exercise: custom });
  const a = { id: 'a', name: 'A Press', aliases: ['press'] };
  const b = { id: 'b', name: 'B Press', aliases: ['press'] };
  assert.deepEqual(resolveLoggedExercise('Log 8 reps of press', [], [a, b]), { kind: 'ambiguous', options: [a, b] });
});

test('does not treat bare sets, corrections, plans, or questions as exercise names', () => {
  for (const text of ['Log 8 reps', 'Log 60 kg for 8 reps', 'Log 8 reps for the next workout',
    'Log 8 reps of abs; actually cancel that', 'Could you log 10 reps of abs?', 'Log 3 sets of 8 reps of abs',
    'I did 8 reps of abs and 10 reps of squats', 'What should I log for 8 reps?']) {
    assert.equal(resolveLoggedExercise(text), null, text);
  }
});

test('search reaches the entire catalogue, aliases and custom exercises', () => {
  const custom = { id: 'custom', name: 'Orion Press', aliases: [] };
  const exercises = [...defaultExerciseCatalogue, custom];
  assert.equal(searchExercises('', exercises).length, defaultExerciseCatalogue.length + 1);
  assert.equal(searchExercises('bench press', exercises)[0].name, 'Barbell Bench Press - Medium Grip');
  assert.ok(searchExercises('rear cable fly', exercises).some(exercise => exercise.name === 'Cable Rear Delt Fly'));
  assert.equal(searchExercises('orion', exercises)[0], custom);
});
