import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startBackgroundWorkout } from '../src/native/backgroundWorkoutStart.ts';
import { observeForegroundWorkoutShortcut } from '../src/native/foregroundWorkoutShortcut.ts';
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

test('activity displays the next exercise without replacing the current exercise or set', () => {
  const activity = workoutActivity({ ...workout, nextExercise: squat }, 'Listening');
  assert.equal(activity.nextExercise, 'Squat');
  assert.equal(activity.exercise, 'Bench');
  assert.equal(activity.lastSet, '8 × 80 kg');
});

test('the Live Activity uses the selected display unit without rewriting stored sets', () => {
  assert.equal(workoutActivity(workout, 'Listening', 'lb').lastSet, '8 × 176.37 lb');
  assert.equal(workoutActivity(workout, 'Listening', 'kg').lastSet, '8 × 80 kg');
  assert.equal(workout.sets.at(-1).record.actual[1].unit, 'kg');
});

test('foreground shortcuts queued before or during activation are consumed without replay', async () => {
  let queued = true;
  let started = 0;
  let notify;
  const bridge = {
    addListener(name, listener) {
      assert.equal(name, 'onStartWorkoutIntent');
      notify = listener;
      return { remove() { notify = undefined; } };
    },
    async consumeStartWorkoutIntent() {
      const requested = queued;
      queued = false;
      return requested;
    },
  };
  const start = () => { started++; };
  observeForegroundWorkoutShortcut(bridge, 'wait', start);
  assert.equal(queued, true);
  assert.equal(notify, undefined);

  const stopDiscarding = observeForegroundWorkoutShortcut(bridge, 'discard', start);
  assert.equal(queued, false);
  queued = true;
  notify();
  stopDiscarding();

  const stopStarting = observeForegroundWorkoutShortcut(bridge, 'start', start);
  await Promise.resolve();
  assert.equal(started, 0);

  queued = true;
  notify();
  await Promise.resolve();
  assert.equal(started, 1);
  stopStarting();
});

test('a background shortcut commits the workout before authorizing activity and microphone', async () => {
  const calls = [];
  let recording = false;
  await startBackgroundWorkout({
    async startWorkout() { calls.push('workout'); return workout; },
    async prepare(activity) { calls.push('activity'); assert.equal(activity.workoutId, workout.streamId); return true; },
    isRecording: () => recording,
    async startRecording() { calls.push('microphone'); recording = true; },
    async complete(started) { calls.push('complete'); assert.equal(started, true); return true; },
    async stopRecording() { assert.fail('Recording was authorized'); },
  });
  assert.deepEqual(calls, ['workout', 'activity', 'microphone', 'complete']);
});

test('a denied Live Activity never starts recording, and a late acknowledgment stops new capture', async () => {
  let recording = false;
  const calls = [];
  const options = {
    async startWorkout() { return workout; },
    isRecording: () => recording,
    async startRecording() { calls.push('start'); recording = true; },
    async complete(started) { calls.push(started); return false; },
    async stopRecording() { calls.push('stop'); recording = false; },
  };
  await startBackgroundWorkout({ ...options, async prepare() { return false; } });
  assert.deepEqual(calls, [false]);
  await startBackgroundWorkout({ ...options, async prepare() { return true; } });
  assert.deepEqual(calls, [false, 'start', true, 'stop']);
  assert.equal(recording, false);
});

test('background shortcut failure cleans up a capture that was not detected as hands-free', async () => {
  let microphoneOpen = false;
  await startBackgroundWorkout({
    async startWorkout() { return workout; },
    async prepare() { return true; },
    isRecording: () => false,
    async startRecording() { microphoneOpen = true; },
    async complete(recording) { assert.equal(recording, false); return true; },
    async stopRecording() { assert.equal(microphoneOpen, true); microphoneOpen = false; },
  });
  assert.equal(microphoneOpen, false);
});
