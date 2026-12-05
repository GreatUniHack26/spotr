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
    exercises: ['Barbell Bench Press: 80kg x8, 85kg x6 (1 planned left)'], lastSet: '85kg x6', awaiting: 'How many reps?', recentWorkouts: [],
  });
  assert.deepEqual(workoutContext(null, 'lb', null), { unit: 'lb', workoutName: null, activeExercise: null, exercises: [], lastSet: null, awaiting: null, recentWorkouts: [] });
  assert.equal(questionText({ question: 'sets_done', exercise: 'Bench Press' }), 'how many sets did i do on Bench Press');
});

test('earlier workouts are summed up for Claude, newest first, current one excluded', async () => {
  const { recentWorkouts } = await import('../src/voice/understand.ts');
  const day = 86_400_000;
  const now = Date.parse('2026-12-05T20:00:00Z');
  const event = (stream, lamport, operations, at) => ({ id: `${stream}-${lamport}`, stream_id: stream, event_type: 'command', target_event_id: null,
    payload: { source: 'voice', operations }, lamport, device_id: 'd', device_sequence: lamport, owner_id: 'o', schema_version: 1, occurred_at: at });
  const workoutOps = (name, at) => [{ op: 'workout.create', name, notes: '', started_at: at, timezone: 'UTC', routine_snapshot: null }];
  const block = id => ({ op: 'block.put', block: { id, exercise_id: 'pull', exercise_name: 'Weighted Pull-up', category: 'strength', position: 0, group_id: null, notes: '' } });
  const set = (id, block, reps, kg) => ({ op: 'set.put', corrects_event_id: null, set: { id, block_id: block, position: 0, set_type: 'working', status: 'completed',
    targets: [], actual: [{ code: 'reps', value: reps, unit: 'rep' }, { code: 'weight', value: kg, unit: 'kg' }], performed_at: null, review_state: 'unreviewed', notes: '' } });
  const old = new Date(now - 2 * day).toISOString();
  const events = [
    event('w1', 1, [...workoutOps('Pull', old), block('b1'), set('s1', 'b1', 9, 25)], old),
    event('w2', 2, workoutOps('Workout', new Date(now).toISOString()), new Date(now).toISOString()),
  ];
  assert.deepEqual(recentWorkouts(events, 'w2', now), ['Pull (2 days ago): Weighted Pull-up 25kg x9']);
});
