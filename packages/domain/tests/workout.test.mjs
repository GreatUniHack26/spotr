import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { defaultExerciseCatalogue, makeWorkoutCommands, parseCommand, startPlanDay } from '@spotr/domain';

test('the planned-set prompt follows exercise positions, skips finished blocks, and clears on undo or switch', async () => {
  const events = [];
  const now = () => '2026-12-05T09:00:00.000Z';
  const store = {
    listEvents: async () => events,
    async append(stream_id, body) {
      const order = events.length + 1;
      const event = { ...body, id: randomUUID(), stream_id, owner_id: 'owner', device_id: 'device',
        schema_version: 1, occurred_at: now(), device_sequence: order, lamport: order };
      events.push(event);
      return event;
    },
  };
  const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
  const commands = makeWorkoutCommands(store, clock);
  const [bench, squat, deadlift, row] = ['Bench Press', 'Barbell Squat', 'Deadlift', 'Barbell Row']
    .map(name => ({ id: randomUUID(), name, category: 'strength', aliases: [] }));
  const block = (exercise, position) => ({ id: randomUUID(), exercise_id: exercise.id, exercise_name: exercise.name,
    category: exercise.category, position, group_id: null, notes: '' });
  const first = block(bench, 0);
  const middle = block(squat, 1);
  const unplanned = block(row, 2);
  const last = block(deadlift, 3);
  const planned = (block, position) => ({ id: randomUUID(), block_id: block.id, position, status: 'planned',
    set_type: 'working', targets: [], actual: [], review_state: 'confirmed', performed_at: null, notes: '' });
  await startPlanDay(store, events, { routine_id: randomUUID(), at_event_id: randomUUID(), name: 'Strength',
    dayName: 'Monday', notes: '', groups: [], blocks: [last, unplanned, first, middle],
    sets: [planned(first, 0), planned(first, 1), planned(middle, 2), planned(last, 3)] },
  { ...clock, now: now(), timezone: 'UTC' });

  const state = () => commands.project(events);
  const log = (source, exercise) => commands.execute({ kind: 'log', metrics: { reps: 8 }, exercise }, state(), source, 'confirmed');
  assert.equal(state().activeBlock.exercise_id, bench.id);
  assert.equal(state().nextExercise, undefined);
  await log('manual');
  assert.equal(state().nextExercise, undefined);
  await log('voice');
  assert.equal(state().nextExercise.exercise_id, squat.id);
  await commands.execute({ kind: 'undo', target: 'set' }, state(), 'manual', 'confirmed');
  assert.equal(state().nextExercise, undefined);
  await log('manual', squat);
  assert.equal(state().nextExercise.exercise_id, row.id);
  await log('manual', bench);
  assert.equal(state().nextExercise.exercise_id, row.id);
  await log('manual', row);
  assert.equal(state().activeBlock.position, 2);
  assert.equal(state().nextExercise, undefined);
  const offPlan = { id: randomUUID(), name: 'Off-plan exercise', category: 'strength', aliases: [] };
  await commands.execute({ kind: 'start', exercise: offPlan }, state(), 'manual', 'confirmed');
  assert.equal(state().activeBlock.exercise_id, offPlan.id);
  assert.equal(state().sets.some(({ record }) => record.block_id === state().activeBlock.id), false);
  await log('manual', deadlift);
  assert.equal(state().nextExercise, undefined);
});

test('undoing the opening named set preserves its workout and later exercises', async () => {
  const events = [];
  const owner_id = randomUUID();
  const device_id = randomUUID();
  const now = () => '2026-12-05T09:00:00.000Z';
  const store = {
    listEvents: async () => events,
    async append(stream_id, body) {
      const order = events.length + 1;
      const event = {
        ...body, id: randomUUID(), stream_id, owner_id, device_id, schema_version: 1,
        occurred_at: now(), device_sequence: order, lamport: order,
      };
      events.push(event);
      return event;
    },
  };
  const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
  const run = text => commands.execute(parseCommand({ text }, defaultExerciseCatalogue).intent,
    commands.project(events), 'voice', 'confirmed');
  const opening = await run('bench press, 80 kg for 8');
  const next = await run('start squat');
  await run('undo last set');

  const state = commands.project(events);
  assert.equal(state?.streamId, opening.stream_id);
  assert.deepEqual(state.blocks.map(block => block.id), [
    opening.payload.operations[1].block.id, next.payload.operations[0].block.id,
  ]);
  assert.equal(state.activeBlock.id, next.payload.operations[0].block.id);
  assert.equal(state.sets.length, 0);
  await assert.rejects(async () => run('undo last set'), /no set to undo/);

  assert.equal((await run('undo')).target_event_id, next.id);
  assert.equal(commands.project(events).sets.length, 0);
  assert.equal((await run('undo')).target_event_id, opening.id);
  assert.equal(commands.project(events), null);
});

test('undo reopens the latest finished workout without undoing a set or reopening archives', async () => {
  const events = [];
  const now = () => '2026-12-05T09:00:00.000Z';
  const store = {
    listEvents: async () => events,
    async append(stream_id, body) {
      const order = events.length + 1;
      const event = { ...body, id: randomUUID(), stream_id, owner_id: 'owner', device_id: 'device',
        schema_version: 1, occurred_at: now(), device_sequence: order, lamport: order };
      events.push(event);
      return event;
    },
  };
  const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
  const run = text => commands.execute(parseCommand({ text }, defaultExerciseCatalogue).intent,
    commands.project(events), 'manual', 'confirmed');
  await run('bench press, 80 kg for 8');
  const active = commands.project(events);
  const finish = () => store.append(active.streamId, { event_type: 'command', target_event_id: null,
    payload: { source: 'manual', operations: [{ op: 'workout.update', name: active.workout.name, notes: '',
      started_at: active.workout.started_at, timezone: 'UTC', status: 'completed', ended_at: now() }] } });
  const finished = await finish();
  assert.equal(commands.project(events), null);
  await assert.rejects(() => run('undo last set'), /no set to undo/);
  assert.equal((await run('undo')).target_event_id, finished.id);
  assert.equal(commands.project(events).streamId, active.streamId);
  assert.equal(commands.project(events).sets.length, 1);
  await finish();
  const next = await run('start squat');
  assert.notEqual(next.stream_id, active.streamId);
  assert.equal((await run('undo')).target_event_id, next.id);
  await store.append(active.streamId, { event_type: 'command', target_event_id: null,
    payload: { source: 'manual', operations: [{ op: 'stream.archive' }] } });
  await assert.rejects(() => run('undo'), /nothing to undo/);
});
