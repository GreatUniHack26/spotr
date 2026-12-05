import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile, decide, defaultExerciseCatalogue, parseCommandResult } from '@spotr/domain';
import { activeExerciseTarget, commandMetricContext, displayMetricsFor, exerciseSetRows, exerciseSetSummary, historicalTargetWeight, metricsInUnit, weightText, workoutExercises } from '../src/workoutPresentation.ts';

const block = (id, exercise_id, exercise_name) => ({ id, exercise_id, exercise_name });
const set = (id, block_id, value, unit, reps = 8) => ({ record: { id, block_id, actual: [
  { code: 'weight', value, unit }, { code: 'reps', value: reps, unit: 'rep' },
] } });
const bench1 = block('bench1', 'bench', 'Bench press');
const squat = block('squat', 'squat', 'Squat');
const bench2 = block('bench2', 'bench', 'Bench press');
const bench3 = block('bench3', 'bench', 'Bench press');
const state = { blocks: [bench1, squat, bench2, bench3], activeBlock: bench3, sets: [
  set('b1', bench1.id, 120, 'lb'), set('s1', squat.id, 80, 'kg', 5),
  set('b2', bench2.id, 125, 'lb', 7), set('b3', bench3.id, 57, 'kg', 6),
] };

test('revisited exercises produce one section containing every set once', () => {
  const original = structuredClone(state);
  assert.deepEqual(workoutExercises(state), [
    { exerciseId: 'bench', name: 'Bench press' }, { exerciseId: 'squat', name: 'Squat' },
  ]);
  assert.deepEqual(exerciseSetRows(state, 'bench').map(row => row.record.id), ['b1', 'b2', 'b3']);
  assert.deepEqual(exerciseSetRows(state, 'squat').map(row => row.record.id), ['s1']);
  assert.deepEqual(state, original);
});

test('grouping preserves the immediately preceding visit for Previous', () => {
  const rows = exerciseSetRows(state, 'bench');
  assert.deepEqual(rows.map(row => row.previous?.id), [undefined, 'b1', 'b2']);
  const emptyVisit = block('empty', 'bench', 'Bench press');
  const withEmptyVisit = { ...state, blocks: [bench1, bench2, emptyVisit, bench3] };
  assert.equal(exerciseSetRows(withEmptyVisit, 'bench').at(-1).previous, undefined);
});

test('exact conversions remain available for parsing without altering events', () => {
  const original = structuredClone(state);
  const rows = exerciseSetRows(state, 'bench');
  assert.deepEqual(rows.map(row => weightText(metricsInUnit(row.record, 'lb').weight.value)), ['120', '125', '125.66']);
  assert.deepEqual(rows.map(row => weightText(metricsInUnit(row.record, 'kg').weight.value)), ['54.43', '56.7', '57']);
  assert.equal(metricsInUnit(rows.at(-1).previous, 'kg').weight.unit, 'kg');
  assert.equal(weightText(metricsInUnit(rows.at(-1).previous, 'kg').weight.value), '56.7');
  assert.deepEqual(state, original);
});

test('converted table loads use practical plates without rounding entered values or stored events', () => {
  for (const [kg, lb] of [[47.5, 105], [52.5, 115]]) {
    const record = set('saved', 'bench', kg, 'kg').record;
    const original = structuredClone(record);
    assert.equal(displayMetricsFor(record, 'lb').weight.value, lb);
    assert.equal(displayMetricsFor(record, 'kg').weight.value, kg);
    assert.deepEqual(record, original);
  }
  assert.equal(displayMetricsFor(set('exact', 'bench', 107.5, 'lb').record, 'lb').weight.value, 107.5);
});

test('only converted presentation rounds to practical plates; exact parser context and stored events do not', () => {
  const original = structuredClone(state);
  const rows = exerciseSetRows(state, 'bench');
  assert.deepEqual(rows.map(row => displayMetricsFor(row.record, 'lb').weight.value), [120, 125, 125]);
  assert.deepEqual(rows.map(row => displayMetricsFor(row.record, 'kg').weight.value), [55, 57.5, 57]);
  const sixty = set('60kg', 'bench', 60, 'kg').record;
  assert.equal(displayMetricsFor(sixty, 'lb').weight.value, 130);
  assert.equal(commandMetricContext(sixty, 'lb').preferred.weight.value, 60 / 0.45359237);
  assert.equal(displayMetricsFor(set('micro', 'bench', 0.1, 'kg').record, 'lb').weight.value > 0, true);
  assert.deepEqual(state, original);
});

test('selected-unit context also governs inferred weight corrections; explicit units still win', () => {
  const record = state.sets.at(-1).record;
  const prior = metricsInUnit(record, 'lb');
  const correction = parseCommandResult({ text: 'that was 125' }, defaultExerciseCatalogue, 'lb', prior);
  assert.deepEqual(correction.intent, { kind: 'correct', metrics: { weight: { value: 125, unit: 'lb' } } });
  const explicit = parseCommandResult({ text: 'that was 60 kg' }, defaultExerciseCatalogue, 'lb', prior);
  assert.deepEqual(explicit.intent, { kind: 'correct', metrics: { weight: { value: 60, unit: 'kg' } } });
  assert.deepEqual(record.actual[0], { code: 'weight', value: 57, unit: 'kg' });
});

test('zero-weight and rep-only sets stay valid when changing display units', () => {
  assert.deepEqual(metricsInUnit(set('zero', 'bench', 0, 'kg').record, 'lb').weight, { value: 0, unit: 'lb' });
  assert.deepEqual(metricsInUnit({ actual: [{ code: 'reps', value: 10, unit: 'rep' }] }, 'lb'), { reps: 10 });
});

test('a 20 kg increase stays at the confidence boundary when pounds are selected', () => {
  const { canonical, preferred } = commandMetricContext(set('prior', 'bench', 60, 'kg').record, 'lb');
  const text = '80 kilos for 8';
  const parsed = parseCommandResult({ text, words: text.split(' ').map(text => ({ text, confidence: 99 })) }, defaultExerciseCatalogue, 'lb', preferred);
  assert.equal(decide(parsed, canonical), 'beep');
  assert.deepEqual(canonical.weight, { value: 60, unit: 'kg' });
  assert.equal(preferred.weight.unit, 'lb');
});

test('custom exercises use the previous workout load even when categorized as other', () => {
  const exercise = { id: 'custom', name: 'Orion Press', category: 'other', aliases: [] };
  let id = 0;
  const now = '2026-12-05T10:00:00.000Z';
  const { streamId, body } = compile({
    kind: 'log', exercise, metrics: { reps: 8, weight: { value: 40, unit: 'kg' } },
  }, null, { uuid: () => `id-${++id}`, now, timezone: 'UTC', source: 'manual', review: 'confirmed' });
  const events = [{ ...body, id: 'event', stream_id: streamId, occurred_at: now, lamport: 1,
    schema_version: 1, owner_id: 'owner', device_id: 'device', device_sequence: 1 }];
  assert.deepEqual(historicalTargetWeight(exercise.id, events, 'next-workout', 'kg'), { value: 40, unit: 'kg' });
  assert.equal(weightText(historicalTargetWeight(exercise.id, events, 'next-workout', 'lb').value), '88.18');
  assert.equal(historicalTargetWeight(exercise.id, events, streamId, 'kg'), undefined);
});

test('exercise summary keeps the latest completed metrics in the chosen unit when later sets are planned', () => {
  const logged = set('logged', bench1.id, 120, 'lb');
  logged.record.status = 'completed';
  const planned = { record: { id: 'planned', block_id: bench3.id, status: 'planned', actual: [] } };
  const workout = { ...state, sets: [logged, planned] };
  const summary = exerciseSetSummary(workout, 'bench', 'kg');
  assert.equal(summary.planned, 1);
  assert.equal(summary.latest.reps, 8);
  assert.equal(summary.latest.weight.unit, 'kg');
  assert.equal(weightText(summary.latest.weight.value), '55');
  assert.deepEqual(exerciseSetSummary({ ...workout, sets: [planned] }, 'bench', 'kg'), { latest: null, planned: 1 });
});

const target = (blockId, status, reps, type = 'working') => ({ record: {
  block_id: blockId, status, set_type: type, targets: reps.map(value => ({ code: 'reps', value })),
} });

test('coach line uses the next planned rep target without borrowing the historical load', () => {
  const workout = { ...state, sets: [
    target(bench3.id, 'completed', [6]),
    target(squat.id, 'planned', [5]),
    target(bench3.id, 'planned', [8, 12]),
    target(bench3.id, 'planned', [10]),
    target(bench3.id, 'planned', [], 'failure'),
  ] };
  const historyWeight = { value: 60, unit: 'kg' };
  const displayed = projection => activeExerciseTarget(projection, bench3.id, 'Aim for 60 kg × 6 reps.', undefined, () => historyWeight);
  assert.deepEqual(displayed(workout), { text: 'Aim for 8–12 reps.', weight: undefined });
  assert.deepEqual(displayed({ ...workout, sets: workout.sets.slice(3) }), { text: 'Aim for 10 reps.', weight: undefined });
  assert.deepEqual(displayed({ ...workout, sets: workout.sets.slice(4) }), { text: 'Next set: to failure.', weight: undefined });
  assert.deepEqual(displayed({ ...workout, sets: workout.sets.slice(0, 2) }), { text: 'Aim for 60 kg × 6 reps.', weight: historyWeight });
});

test('a planned rep target stays paired with its own planned load', () => {
  const planned = target(bench3.id, 'planned', [8, 12]);
  planned.record.targets.push({ code: 'weight', value: 50, unit: 'kg' });
  const displayed = activeExerciseTarget({ ...state, sets: [planned] }, bench3.id,
    'Aim for 60 kg × 6 reps.', undefined, () => ({ value: 60, unit: 'kg' }));
  assert.deepEqual(displayed, { text: 'Aim for 8–12 reps.', weight: { value: 50, unit: 'kg' } });
});

test('working weight and reserve guidance take precedence over rep ranges and failure sets', () => {
  const workingWeight = { value: 60, unit: 'kg' };
  const coaching = 'Working weight: 60 kg. Aim for 6 reps with about 2 in reserve.';
  const range = target(bench3.id, 'planned', [8, 12]);
  range.record.targets.push({ code: 'weight', value: 50, unit: 'kg' });
  for (const set of [range, target(bench3.id, 'planned', [], 'failure')]) {
    const displayed = activeExerciseTarget({ ...state, sets: [set] }, bench3.id, coaching, workingWeight,
      () => assert.fail('Explicit working weight should bypass history'));
    assert.deepEqual(displayed, { text: coaching, weight: workingWeight });
  }
});
