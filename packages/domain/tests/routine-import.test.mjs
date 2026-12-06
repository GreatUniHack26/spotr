import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { matchImportedExercise, parseHevyRoutinePage, parseWorkoutCsv } from '../src/index.ts';

const fixture = file => readFile(new URL(`./fixtures/${file}`, import.meta.url), 'utf8');

test('maps Hevy routine fields and exercise order including zero rests and superset ID', async () => {
  const { pageCount, routines: [routine] } = parseHevyRoutinePage(JSON.parse(await fixture('hevy-routines.json')));
  assert.equal(pageCount, 2);
  assert.equal(routine.name, 'Upper Body');
  assert.deepEqual(routine.exercises.map(exercise => exercise.superset), [0, 0]);
  const [bench, custom] = routine.exercises;
  assert.equal(bench.name, 'Bench Press (Barbell)');
  assert.equal(bench.notes, 'Pause at the bottom.');
  assert.deepEqual(bench.sets.map(({ type, weight, rest, notes }) => ({ type, weight, rest, notes })), [
    { type: 'warmup', weight: { value: 20, unit: 'kg' }, rest: 90, notes: '' },
    { type: 'working', weight: { value: 60, unit: 'kg' }, rest: 90, notes: '8–12 reps' },
  ]);
  assert.match(matchImportedExercise(bench.name).name, /Barbell Bench Press/);
  assert.equal(matchImportedExercise(custom.name), undefined);
  assert.equal(custom.sets[0].rest, 0);
});

test('converts the latest Strong session of each name into a template with the selected units', async () => {
  const [routine] = parseWorkoutCsv(await fixture('strong.csv'), 'lb');
  assert.equal(routine.name, 'Upper');
  assert.equal(routine.notes, 'New session, not the older one');
  const [bench, cardio] = routine.exercises;
  assert.deepEqual(bench.sets.map(({ type, weight, reps, notes }) => [type, weight?.value, weight?.unit, reps, notes]), [
    ['warmup', 45, 'lb', 10, 'Warmup'], ['working', 125, 'lb', 8, 'Pause\nThen press'],
  ]);
  assert.equal(cardio.sets[0].duration, 120);
  assert.ok(Math.abs(cardio.sets[0].distance - 804.672) < 1e-6);
});

test('keeps only the higher-numbered Strong workout when the title and date match', () => {
  const routines = parseWorkoutCsv([
    'Workout #,Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Workout Notes',
    '4,2026-12-01,Upper,Squat,1,100,5,Workout four',
    '5,2026-12-01,Upper,Squat,1,120,5,Workout five',
    '5,2026-12-01,Upper,Squat,2,115,5,Workout five',
  ].join('\n'), 'kg');
  assert.deepEqual(routines.map(routine => ({
    name: routine.name, notes: routine.notes,
    exercises: routine.exercises.map(exercise => ({
      name: exercise.name, weights: exercise.sets.map(set => set.weight),
    })),
  })), [{
    name: 'Upper', notes: 'Workout five',
    exercises: [{ name: 'Squat', weights: [{ value: 120, unit: 'kg' }, { value: 115, unit: 'kg' }] }],
  }]);
});

test('converts Hevy workout exports without substituting Strong units', async () => {
  const [routine] = parseWorkoutCsv(await fixture('hevy-workouts.csv'), 'lb');
  assert.equal(routine.notes, 'Take it easy');
  assert.equal(routine.exercises[0].notes, 'Control the lowering phase');
  assert.equal(routine.exercises[0].sets[0].reps, 8);
  assert.deepEqual(routine.exercises[0].sets[0].weight, { value: 80, unit: 'kg' });
});

test('preserves the Hevy CSV drop_set type as a spotr dropset', () => {
  const [routine] = parseWorkoutCsv([
    'title,start_time,exercise_title,set_index,set_type',
    'Upper,2026-12-05T10:00:00Z,Bench Press,0,drop_set',
  ].join('\n'), 'kg');
  assert.equal(routine.exercises[0].sets[0].type, 'dropset');
});

test('keeps Hevy imperial weights in pounds and converts distances to meters', () => {
  const [routine] = parseWorkoutCsv([
    'title,start_time,exercise_title,set_index,weight_lbs,distance_miles',
    'Circuit,2026-12-05T10:00:00Z,Barbell Squat,0,155,',
    'Circuit,2026-12-05T10:00:00Z,Treadmill,0,,1.5',
  ].join('\n'), 'kg');
  assert.deepEqual(routine.exercises[0].sets[0].weight, { value: 155, unit: 'lb' });
  assert.equal(routine.exercises[1].sets[0].distance, 2414.016);
});

test('rejects unrecognized and broken inputs without returning a partial import', () => {
  assert.throws(() => parseWorkoutCsv('Date,Weight\n2026-12-01,80', 'kg'), /Hevy or Strong/);
  assert.throws(() => parseWorkoutCsv('Date,Workout Name,Exercise Name,Set Order\n"broken', 'kg'), /invalid routine data/);
  assert.throws(() => parseHevyRoutinePage({ page_count: 1, routines: [{ title: 'name' }] }), /invalid routine data/);
});
