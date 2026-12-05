import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workoutActivity } from '../src/native/workoutActivity.ts';

const now = Date.now();
const bench = { id: 'bench', exercise_name: 'Bench' };
const squat = { id: 'squat', exercise_name: 'Squat' };
const set = (block_id, reps, weight) => ({ record: { block_id, status: 'completed', actual: [
  { code: 'reps', value: reps, unit: 'rep' },
  { code: 'weight', value: weight, unit: 'kg' },
] } });
const workout = {
  streamId: 'workout', workout: { status: 'active', started_at: new Date(now - 60_000).toISOString() },
  archived: false, activeBlock: bench, blocks: [bench, squat],
  sets: [set(bench.id, 8, 70), set(bench.id, 8, 80)],
  timers: [{ block_id: bench.id, status: 'running', started_at: new Date(now).toISOString(), duration_seconds: 90 }],
};

test('activity follows the active block and drops the previous block’s sets and rest timer', () => {
  assert.deepEqual(workoutActivity(workout, 'Listening'), {
    workoutId: 'workout', exercise: 'Bench', lastSet: '8 × 80 kg', setCount: 2, listening: 'Listening',
    startedAt: now - 60_000, restEndsAt: now + 90_000,
  });
  const switched = { ...workout, activeBlock: squat };
  assert.deepEqual(workoutActivity(switched, 'Listening'), {
    workoutId: 'workout', exercise: 'Squat', lastSet: null, setCount: 0, listening: 'Listening',
    startedAt: now - 60_000, restEndsAt: null,
  });
  const logged = { ...switched, sets: [...workout.sets, set(squat.id, 5, 100)] };
  assert.equal(workoutActivity(logged, 'Listening').lastSet, '5 × 100 kg');
  assert.equal(workoutActivity(logged, 'Listening').setCount, 1);
});

test('inactive and archived workouts cannot display an activity', () => {
  assert.equal(workoutActivity(null, 'Listening'), null);
  assert.equal(workoutActivity({ ...workout, archived: true }, 'Listening'), null);
  for (const status of ['completed', 'abandoned']) {
    assert.equal(workoutActivity({ ...workout, workout: { ...workout.workout, status } }, 'Listening'), null);
  }
});
