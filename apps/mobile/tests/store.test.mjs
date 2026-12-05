import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { defaultExerciseCatalogue, editablePlan, finishWorkout, makeWorkoutCommands, metricsFor, nextPlanDay, parseCommand, parseHevyRoutinePage,
  plannedReps, planConversation, planDayChoice, routineConversation, routinePreset, savedPlans, savePlan, startPlanDay } from '@spotr/domain';
import { commitCommand, setActiveExerciseRest } from '../src/data/commands.ts';
import { createStore } from '../src/data/store.ts';
import { activityRows } from '../src/ui/activity.ts';
import { parseSavedWorkingWeights, recordWorkingWeight, replaceWorkingWeight, workingWeightFor } from '../src/ui/workingWeight.ts';
import { workoutConversation } from '../src/workoutConversation.ts';

const migration = await readFile(new URL('../../../database/sqlite/001_initial.sql', import.meta.url), 'utf8');
const assets = JSON.parse(await readFile(new URL('../src/data/clientAssets.json', import.meta.url), 'utf8'));
const now = () => '2026-12-05T09:00:00.000Z';

test('chat routes a plan name mentioning unavailable equipment to the plan builder', () => {
  const route = (text, draft = null) => workoutConversation(text, draft, undefined, undefined, new Map(), 'kg');
  const created = route('Create a workout plan called No Bench');
  assert.equal(created?.plan?.kind, 'ask');
  assert.equal(created.plan.draft.name, 'No Bench');
  const afterWorkout = route('I finished my workout, create a workout plan called No Bench');
  assert.equal(afterWorkout?.plan?.draft.name, 'No Bench');
  const renamed = route('Rename the plan to Without a Bench', created.plan.draft);
  assert.equal(renamed?.plan?.draft.name, 'Without a Bench');
  assert.ok(route('I only have dumbbells, no bench', created.plan.draft)?.recommendation);
});

test('a self-cancelled set log acknowledges the discard instead of offering equipment advice', () => {
  const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === 'Leg Press');
  const active = { exercise_id: exercise.id };
  const route = text => workoutConversation(text, null, active, undefined, new Map(), 'kg');
  const text = 'Log 55 kg for 8 reps, the cable station is busy, actually cancel that';
  assert.deepEqual(route(text), { discardedCommand: 'Command discarded.' });
  assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null);
  assert.match(route('The cable station is busy').recommendation.reply, /Instead of Leg Press/);
});

test('an explicit draft rename wins over workout commands while exercising', () => {
  const draft = { name: 'Original', days: [] };
  const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === 'Leg Press');
  for (const name of ['10-Rep Monday', '5x5 Strength']) {
    const route = workoutConversation(`Rename the plan to "${name}"`, draft, { exercise_id: exercise.id }, undefined, new Map(), 'kg');
    assert.deepEqual(route?.plan?.draft, { ...draft, name });
  }
});

test('a tentative day proposal updates the open draft instead of starting a saved workout', () => {
  const draft = { name: 'Strength', count: 2, days: [] };
  const route = text => workoutConversation(text, draft, undefined, undefined, new Map(), 'kg');
  const result = route('Can we do Day 1 bench press 3x8?');
  assert.equal(result?.plan?.kind, 'ask');
  assert.deepEqual(result.plan.draft.days[0].exercises[0].target, { sets: 3, reps: 8 });
  assert.equal(result.plan.draft.days[0].exercises[0].exercise.name, 'Barbell Bench Press - Medium Grip');
  assert.deepEqual(route('Start Day 1'), { action: { kind: 'start', index: 0, label: undefined } });
  assert.ok(route('How many reps should I do for Day 1?')?.questionReply);
});

test('a set log takes priority over a follow-up question about starting a plan', () => {
  const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === 'Chest Press (Machine)');
  for (const log of ['Log 60 kg for 8 reps', 'I did 60 kg for 8 reps']) {
    const text = `${log}. Should I start Day 1 or rest?`;
    assert.equal(workoutConversation(text, null, { exercise_id: exercise.id }, undefined, new Map(), 'kg'), null);
    assert.deepEqual(parseCommand({ text }, defaultExerciseCatalogue)?.intent, {
      kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 },
    });
  }
});

test('questions about whether to start a plan get advice instead of a start action', () => {
  const route = text => workoutConversation(text, null, undefined, undefined, new Map(), 'kg');
  for (const text of ['Please should I start Day 1 or rest?', 'Should I start Day 1',
    'Can we start Day 1 or rest?', 'Do you think I should start Day 1?']) {
    const result = route(text);
    assert.equal(result?.action, undefined, text);
    assert.ok(result?.questionReply, text);
  }
  assert.equal(route('Please can we start Day 1?')?.action?.kind, 'start');
});

test('proposed workout targets go to advice rather than the set logger', () => {
  for (const text of ['Do you think I should start my next workout at 60 kg for 8 reps',
    'Should I start my next workout at 60 kg for 8 reps', 'For my next workout, 60 kg for 8 reps']) {
    assert.ok(workoutConversation(text, null, undefined, undefined, new Map(), 'kg')?.questionReply, text);
    assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null, text);
  }
});

test('a separate rest alternative makes a workout start request advice', () => {
  const text = 'Can we start Day 1? Or should I rest?';
  const result = workoutConversation(text, null, undefined, undefined, new Map(), 'kg');
  assert.equal(result?.action, undefined);
  assert.ok(result?.questionReply);
});

test('a set after a workout advice question is still logged', () => {
  const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === 'Chest Press (Machine)');
  for (const log of ['Log 60 kg for 8 reps', 'I did 60 kg for 8 reps']) {
    const text = `Should I start Day 1 or rest? ${log}.`;
    assert.equal(workoutConversation(text, null, { exercise_id: exercise.id }, undefined, new Map(), 'kg'), null, text);
    assert.deepEqual(parseCommand({ text }, defaultExerciseCatalogue)?.intent, {
      kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 },
    }, text);
  }
});

test('a complete next-workout proposal saves the open draft', () => {
  const draft = { name: 'Strength', count: 2, days: [] };
  const text = 'For my next workout, Day 1 bench press 3x8 and Day 2 squat 3x5';
  const result = workoutConversation(text, draft, undefined, undefined, new Map(), 'kg');
  assert.equal(result?.plan?.kind, 'save');
  assert.deepEqual(result.plan.plan.days.map(day => day.exercises.map(({ sets, reps }) => [sets, reps])), [[[3, 8]], [[3, 5]]]);
});

test('a completed set does not inherit a planned load from the same message', () => {
  const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === 'Chest Press (Machine)');
  for (const followUp of [", next time I'll use 65 kg", ', for my next workout at 65 kg',
    ', next time, 65 kg', ' at 65 kg next time', " and I'll use 65 kg", ", I'm planning to use 65 kg"]) {
    const text = `Should I start Day 1 or rest? I did 8 reps${followUp}.`;
    assert.equal(workoutConversation(text, null, { exercise_id: exercise.id }, undefined, new Map(), 'kg'), null, text);
    assert.deepEqual(parseCommand({ text }, defaultExerciseCatalogue)?.intent, {
      kind: 'log', metrics: { reps: 8 },
    }, text);
  }
});

test('a trailing question does not add an exercise to the plan draft', () => {
  const draft = { name: 'Strength', count: 2, days: [] };
  for (const question of ['is that enough?', 'is 3x8 enough?']) {
    const text = `For my next workout, Day 1 bench press 3x8, ${question}`;
    const result = workoutConversation(text, draft, undefined, undefined, new Map(), 'kg');
    assert.equal(result?.plan, undefined, text);
    assert.ok(result?.questionReply, text);
  }
});

test('future-dated commands do not act on the current workout', () => {
  for (const text of ['Undo last set next time', 'Repeat the last set next workout',
    'Start bench press tomorrow', 'Start Day 1 tomorrow', 'Start my next workout tomorrow']) {
    const result = workoutConversation(text, null, undefined, undefined, new Map(), 'kg');
    assert.equal(result?.action, undefined, text);
    assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null, text);
    assert.ok(result?.questionReply, text);
  }
  assert.equal(workoutConversation('Start my next workout', null, undefined, undefined, new Map(), 'kg')?.action?.kind, 'start');
});

test('a completed set after a future plan keeps only the reported metrics', () => {
  for (const text of ["Next time I'll do 65 kg, but I got 8 reps at 60 kg today",
    "Next time I'll do 65 kg, but I did 8 reps at 60 kg", "Next time I'll do 65 kg, 8 reps at 60 kg today",
    'Next time I do not want to use 65 kg, but I got 8 reps at 60 kg today']) {
    assert.equal(workoutConversation(text, null, undefined, undefined, new Map(), 'kg'), null, text);
    assert.deepEqual(parseCommand({ text }, defaultExerciseCatalogue)?.intent, {
      kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 },
    }, text);
  }
});

test('a workout question is acknowledged without adding exercises to the draft', () => {
  const draft = { name: 'Strength', count: 2, days: [] };
  const text = 'How many reps should I do for 3 sets on bench press?';
  assert.deepEqual(workoutConversation(text, draft, undefined, undefined, new Map(), 'kg'),
    { questionReply: 'That’s a question, not a plan entry. Tell me which exercise and targets you’d like to add.' });
  assert.equal(planConversation(text, draft, defaultExerciseCatalogue), null);
});

test('a target in a follow-up question does not turn the message into a draft entry', () => {
  const draft = { name: 'Strength', count: 2, days: [] };
  for (const text of ['Day 1 bench press, does 3x8 sound right?', 'Day 1 bench press, does 3x8 sound right']) {
    assert.equal(planConversation(text, draft, defaultExerciseCatalogue), null);
    assert.ok(workoutConversation(text, draft, undefined, undefined, new Map(), 'kg')?.questionReply);
  }
});

test('an occupied machine with a name does not rename a workout draft', () => {
  const draft = { name: 'Strength', days: [] };
  const text = 'the machine called Leg Press is occupied';
  const routed = workoutConversation(text, draft, undefined, undefined, new Map(), 'kg');
  assert.match(routed?.recommendation?.reply ?? '', /Instead of Leg Press/);
  assert.equal(draft.name, 'Strength');
  for (const verb of ['Name', 'Call', 'Rename']) {
    const renamed = workoutConversation(`${verb} my routine No Bench`, draft, undefined, undefined, new Map(), 'kg');
    assert.equal(renamed?.plan?.draft.name, 'No Bench');
  }
});

async function hevyRoutine() {
  const fixture = new URL('../../../packages/domain/tests/fixtures/hevy-routines.json', import.meta.url);
  return parseHevyRoutinePage(JSON.parse(await readFile(fixture, 'utf8'))).routines[0];
}

test('returning to an exercise in the same workout restores its working weight after reload', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = text => commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    const first = commands.project(await run('start chest press'));
    const blockId = first.activeBlock.id;
    const initial = recordWorkingWeight({ blockId, weight: { value: 65, unit: 'kg' }, rir: 2 }, null, first.lastCommandId);
    const updated = recordWorkingWeight({ ...initial, weight: { value: 67.5, unit: 'kg' } }, initial, first.lastCommandId);
    await run('switch to leg press');
    const reloaded = parseSavedWorkingWeights(JSON.stringify(replaceWorkingWeight([], blockId, updated)));
    const returned = commands.project(await run('switch to chest press'));
    assert.notEqual(returned.activeBlock.id, blockId);
    assert.deepEqual(workingWeightFor(reloaded, returned.activeBlock.id, returned.blocks)?.weight, { value: 67.5, unit: 'kg' });
    await finishWorkout(store, await store.listEvents(), now(), 'manual');
    const newWorkout = commands.project(await run('start chest press'));
    assert.equal(workingWeightFor(reloaded, newWorkout.activeBlock.id, newWorkout.blocks), null);
  } finally {
    db.close();
  }
});

function connect(file) {
  const database = new DatabaseSync(file);
  return {
    close: () => database.close(),
    execAsync: sql => database.exec(sql),
    getFirstAsync: (sql, params = []) => database.prepare(sql).get(...params) ?? null,
    getAllAsync: (sql, params = []) => database.prepare(sql).all(...params),
    runAsync: (sql, params) => database.prepare(sql).run(...params),
    async withTransactionAsync(task) {
      database.exec('BEGIN IMMEDIATE');
      try {
        await task();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('custom exercises persist across reopen, deduplicate by name and enqueue owner-scoped sync', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-custom-'));
  const path = join(directory, 'workout.db');
  let db = connect(path);
  try {
    const first = await createStore(db, migration, randomUUID, now);
    const exercise = await first.createCustomExercise('  Orion   Push-Up ', 'dumbbell');
    assert.equal(exercise.name, 'Orion Push-Up');
    assert.equal((await first.createCustomExercise('orion push up')).id, exercise.id);
    assert.equal((await first.createCustomExercise('bench press')).name, 'Barbell Bench Press - Medium Grip');
    db.close();
    db = connect(path);
    const store = await createStore(db, migration, randomUUID, now);
    assert.deepEqual(await store.listCustomExercises(), [exercise]);
    assert.deepEqual(await store.getCustomExerciseEquipment(exercise.id), ['dumbbell']);
    assert.deepEqual(await store.getEquipmentPreference(exercise.id), { equipment: 'dumbbell' });
    const batch = await store.listPendingSyncBatch(10, now());
    assert.deepEqual(batch.exercises.map(({ id, owner_id }) => [id, owner_id]), [[exercise.id, store.ownerId]]);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('automatically creating an exercise and logging a set is atomic', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const log = name => store.logCustomExercise(name, { reps: 8 }, 'voice', 'confirmed', 'UTC', { equipment: 'dumbbell' });
    await db.execAsync("CREATE TRIGGER fail_append BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'append failed'); END");
    await assert.rejects(log('Orion Push-Up'), /append failed/);
    assert.deepEqual(await store.listCustomExercises(), []);
    assert.deepEqual(await store.listEvents(), []);
    assert.equal(await store.getPendingSyncCount(), 0);
    await db.execAsync('DROP TRIGGER fail_append');
    const events = await log('Orion Push-Up');
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const projection = commands.project(events);
    assert.equal(projection.activeBlock.exercise_id, (await store.listCustomExercises())[0].id);
    assert.deepEqual(metricsFor(projection.sets[0].record), { reps: 8 });
    assert.equal((await log('orion push up')).length, 2);
    assert.equal((await store.listCustomExercises()).length, 1);
  } finally {
    db.close();
  }
});

test('exercise preferences override per owner and stale sync acknowledgments keep newer writes queued', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const exercise = defaultExerciseCatalogue.find(item => item.name === 'Barbell Squat');
    await store.setEquipmentPreference(exercise.id, { equipment: 'smith_machine' });
    const [first] = (await store.listPendingSyncBatch(10, now())).equipment_preferences;
    await store.setEquipmentPreference(exercise.id, { equipment: 'barbell' });
    await store.markEquipmentPreferencesSynced([first.id]);
    const [second] = (await store.listPendingSyncBatch(10, now())).equipment_preferences;
    assert.ok(second.revision > first.revision);
    const pull = equipment_preferences => store.applyRemoteSyncBatch({
      streams: [], exercises: [], events: [], equipment_preferences, nextCursor: null, pulledAt: now(),
    });
    await pull([first]);
    assert.deepEqual(await store.getEquipmentPreference(exercise.id), { equipment: 'barbell' });
    await assert.rejects(pull([{ ...second, owner_id: randomUUID() }]), /another owner/);
    await pull([{ ...second, id: randomUUID(), revision: second.revision + 1, preference: null }]);
    assert.equal(await store.getEquipmentPreference(exercise.id), null);
    assert.equal(await store.getPendingSyncCount(), 0);
  } finally { db.close(); }
});

test('editing a saved routine changes future starts without rewriting completed sessions', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    await savePlan(store, routinePreset('Full body', 'Failure'), randomUUID, 'manual');
    const [original] = savedPlans(await store.listEvents());
    const clock = { uuid: randomUUID, now: now(), timezone: 'UTC' };
    await startPlanDay(store, await store.listEvents(), original.days[0], clock);
    const commands = makeWorkoutCommands(store, { ...clock, now, timezone: () => 'UTC' });
    const logged = await commitCommand(store, commands, { kind: 'log', metrics: { reps: 10 } }, 'manual', 'confirmed');
    assert.equal(commands.project(logged).sets[0].record.set_type, 'failure');
    await finishWorkout(store, logged, now(), 'manual');
    const changed = editablePlan(original, defaultExerciseCatalogue);
    changed.name = 'New routine name';
    changed.days[0].exercises[0] = { ...changed.days[0].exercises[0], sets: 3, failure: false, reps: 8, maxReps: 12, restSeconds: 75 };
    await savePlan(store, changed, randomUUID, 'manual', original);
    const events = await store.listEvents();
    const plans = savedPlans(events);
    assert.equal(plans.length, 1);
    const [updated] = plans;
    assert.equal(updated.name, 'New routine name');
    assert.equal(updated.days[0].routine_id, original.days[0].routine_id);
    const oldStart = events.find(event => event.payload.operations?.some(op => op.op === 'workout.create'));
    assert.equal(oldStart.payload.operations[0].routine_snapshot.blocks[0].restSeconds, undefined);
    assert.equal(plannedReps(oldStart.payload.operations[0].routine_snapshot.sets[0]), 'Failure');
    await startPlanDay(store, events, updated.days[0], clock);
    const projected = commands.project(await store.listEvents());
    assert.equal(projected.activeBlock.restSeconds, 75);
    assert.equal(plannedReps(projected.sets[0].record), '8–12');
  } finally {
    db.close();
  }
});

test('a rep correction after a log updates the set rather than a routine target', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    await savePlan(store, routinePreset('Full body', 'Rep range'), randomUUID, 'manual');
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const text = 'Change reps to 10';
    const logged = await commitCommand(store, commands, parseCommand({ text: 'bench press 8 reps' }, defaultExerciseCatalogue).intent,
      'manual', 'confirmed');
    assert.equal(routineConversation(text, savedPlans(logged), defaultExerciseCatalogue, null), null);
    const result = await commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    assert.equal(commands.project(result).sets.length, 1);
    assert.equal(metricsFor(commands.project(result).sets[0].record).reps, 10);
    assert.deepEqual(savedPlans(result), savedPlans(logged));
  } finally { db.close(); }
});

test('active workout rest changes the current block without changing its routine or sets', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    await savePlan(store, routinePreset('Full body', 'Failure'), randomUUID, 'manual');
    const events = await store.listEvents();
    const [routine] = savedPlans(events);
    await startPlanDay(store, events, routine.days[0], { uuid: randomUUID, now: now(), timezone: 'UTC' });
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const state = commands.project(await store.listEvents());
    const id = state.activeBlock.id;
    const withRest = await setActiveExerciseRest(store, id, 90);
    assert.deepEqual(commands.project(withRest).activeBlock, { ...state.activeBlock, restSeconds: 90 });
    assert.deepEqual(commands.project(withRest).sets, state.sets);
    assert.equal(activityRows(withRest)[0].restUpdated, true);
    assert.equal((await setActiveExerciseRest(store, id, 90)).length, withRest.length);
    assert.equal(savedPlans(withRest)[0].days[0].blocks[0].restSeconds, undefined);
    await assert.rejects(setActiveExerciseRest(store, state.blocks[1].id, 60), /active exercise changed/);
    await setActiveExerciseRest(store, id, undefined);
    assert.equal(commands.project(await store.listEvents()).activeBlock.restSeconds, undefined);
  } finally {
    db.close();
  }
});

test('new exercise visits inherit the latest workout rest, including Off, before routine rest', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const plan = routinePreset('Full body', 'Rep range');
    const [first, second] = plan.days[0].exercises;
    await savePlan(store, { ...plan, days: [{ name: 'Day 1', exercises: [
      { ...first, sets: 1, restSeconds: 120 }, { ...second, sets: 1 },
    ] }] }, randomUUID, 'manual');
    const events = await store.listEvents();
    const [routine] = savedPlans(events);
    await startPlanDay(store, events, routine.days[0], { uuid: randomUUID, now: now(), timezone: 'UTC' });
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = async intent => commands.project(await commitCommand(store, commands, intent, 'manual', 'confirmed'));
    const state = await run({ kind: 'log', metrics: { reps: 8 } });
    await setActiveExerciseRest(store, state.activeBlock.id, 90);
    assert.equal((await run({ kind: 'start', exercise: second.exercise })).activeBlock.restSeconds, undefined);
    const returned = await run({ kind: 'log', exercise: first.exercise, metrics: { reps: 8 } });
    assert.notEqual(returned.activeBlock.id, state.activeBlock.id);
    assert.equal(returned.activeBlock.restSeconds, 90);
    assert.equal(returned.sets.at(-1).record.block_id, returned.activeBlock.id);

    await setActiveExerciseRest(store, returned.activeBlock.id, undefined);
    await run({ kind: 'start', exercise: second.exercise });
    const off = await run({ kind: 'start', exercise: first.exercise });
    assert.equal(off.activeBlock.restSeconds, undefined);

    await store.append(off.streamId, { event_type: 'command', target_event_id: null, payload: {
      source: 'manual', operations: off.blocks.filter(block => block.exercise_id === first.exercise.id)
        .map(block => ({ op: 'entity.remove', entity_type: 'block', entity_id: block.id })),
    } });
    assert.equal((await run({ kind: 'start', exercise: first.exercise })).activeBlock.restSeconds, 120);
  } finally {
    db.close();
  }
});

test('a rest write based on a stale workout cannot undo a concurrent exercise switch', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = text => commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    const original = commands.project(await run('start bench press')).activeBlock;
    let switched;
    const racingStore = { ...store, async append(streamId, body, expectedCount) {
      switched = commands.project(await run('start squat')).activeBlock;
      return store.append(streamId, body, expectedCount);
    } };
    await assert.rejects(setActiveExerciseRest(racingStore, original.id, 90), /data changed/);
    const state = commands.project(await store.listEvents());
    assert.equal(state.activeBlock.id, switched.id);
    assert.equal(state.blocks.find(block => block.id === original.id).restSeconds, undefined);
  } finally { db.close(); }
});

test('a reopened earlier block supersedes a later-positioned visit in event order', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const [first, second] = routinePreset('Full body', 'Rep range').days[0].exercises;
    await savePlan(store, { name: 'Rest order', days: [{ name: 'Day 1', exercises: [
      { ...first, sets: 1, restSeconds: 120 }, { ...second, sets: 1 },
    ] }] }, randomUUID, 'manual');
    const events = await store.listEvents();
    await startPlanDay(store, events, savedPlans(events)[0].days[0], { uuid: randomUUID, now: now(), timezone: 'UTC' });
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = intent => commitCommand(store, commands, intent, 'manual', 'confirmed');
    const log = { kind: 'log', metrics: { reps: 8 } };
    const initial = await run(log);
    const earlier = commands.project(initial).activeBlock;
    await run({ kind: 'start', exercise: second.exercise });
    const laterState = commands.project(await run({ ...log, exercise: first.exercise }));
    const later = laterState.activeBlock;
    assert.ok(later.position > earlier.position);
    await setActiveExerciseRest(store, later.id, 75);

    await store.append(laterState.streamId, { event_type: 'undo', target_event_id: initial.at(-1).id, payload: {} });
    assert.equal(commands.project(await run({ kind: 'start', exercise: first.exercise })).activeBlock.id, earlier.id);
    await setActiveExerciseRest(store, earlier.id, 45);
    const redo = (await run(log)).at(-1).payload.operations[0].set;
    await run({ kind: 'start', exercise: second.exercise });
    const returned = commands.project(await run({ kind: 'start', exercise: first.exercise })).activeBlock;
    assert.notEqual(returned.id, earlier.id);
    assert.equal(returned.restSeconds, 45);

    await store.append(laterState.streamId, { event_type: 'command', target_event_id: null, payload: {
      source: 'voice', operations: [{ op: 'set.put', corrects_event_id: null, set: {
        ...redo, id: randomUUID(), block_id: later.id,
      } }],
    } });
    assert.equal(commands.project(await run({ kind: 'start', exercise: first.exercise })).activeBlock.restSeconds, 75);
  } finally {
    db.close();
  }
});

test('creates a plan from chat, reopens SQLite, and starts separate workouts from its planned targets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-plan-'));
  const path = join(directory, 'workout.db');
  let db = connect(path);
  try {
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    let store = await createStore(db, migration, randomUUID, now);
    const first = planConversation('Build a 2 day plan named Strength', null, defaultExerciseCatalogue);
    const followUp = planConversation('Monday bench press 3x8 and squat 2x5; Thursday deadlift 3x5', first.draft, defaultExerciseCatalogue);
    assert.equal(followUp.kind, 'save');
    const routineEvents = await savePlan(store, followUp.plan, randomUUID, 'voice');
    assert.deepEqual(routineEvents.map(event => event.lamport), [1, 2]);
    assert.equal((await db.getAllAsync("SELECT * FROM streams WHERE kind = 'routine'")).length, 2);
    db.close();
    db = connect(path);
    store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, clock);
    const events = await store.listEvents();
    const [plan] = savedPlans(events);
    assert.equal(plan.name, 'Strength');
    assert.deepEqual(activityRows(events).map(row => row.event), [...events].reverse());
    assert.equal(commands.project(events), null);
    assert.deepEqual(plan.days.map(day => day.dayName), ['Monday', 'Thursday']);
    assert.equal(nextPlanDay(plan, events), 0);
    const sessionClock = { ...clock, now: now(), timezone: 'UTC' };
    const session = await startPlanDay(store, events, plan.days[0], sessionClock);
    const sessionEvents = await store.listEvents();
    const projection = commands.project(sessionEvents);
    assert.deepEqual(projection.blocks.map(block => block.exercise_id), plan.days[0].blocks.map(block => block.exercise_id));
    assert.equal(projection.activeBlock.id, projection.blocks[0].id);
    assert.notEqual(projection.blocks[0].id, plan.days[0].blocks[0].id);
    assert.equal(projection.sets.length, 5);
    assert.ok(projection.sets.every(({ record }) => record.status === 'planned' && !record.actual.length));
    assert.equal(projection.sets[0].record.targets[0].value, 8);
    assert.equal(projection.routineId, plan.days[0].routine_id);
    const progress = saved => activityRows(saved).filter(row => row.progress).map(({ progress: summary }) =>
      summary.exercises.map(({ completed, planned }) => [completed, planned]));
    assert.deepEqual(progress(sessionEvents), [[[0, 3], [0, 2]]]);
    await assert.rejects(startPlanDay(store, sessionEvents, plan.days[1], sessionClock), /active workout/);
    const updated = await commitCommand(store, commands, { kind: 'log', metrics: { reps: 7 } }, 'manual', 'confirmed');
    const sets = commands.project(updated).sets;
    assert.equal(sets.length, 5);
    assert.equal(sets[0].record.status, 'completed');
    assert.equal(sets[0].record.targets[0].value, 8);
    assert.equal(sets[0].record.actual[0].value, 7);
    assert.deepEqual(progress(updated), [[[1, 3], [0, 2]]]);
    const withUndo = await commitCommand(store, commands, { kind: 'undo', target: 'set' }, 'manual', 'confirmed');
    assert.equal(commands.project(withUndo).sets[0].record.status, 'planned');
    const namedLog = await commitCommand(store, commands, {
      kind: 'log', exercise: followUp.plan.days[0].exercises[1].exercise, metrics: { reps: 5 },
    }, 'voice', 'confirmed');
    assert.deepEqual(progress(namedLog), [[[0, 3], [1, 2]]]);
    const namedUndo = await commitCommand(store, commands, { kind: 'undo', target: 'set' }, 'voice', 'confirmed');
    assert.equal(commands.project(namedUndo).activeBlock.id, projection.blocks[1].id);
    assert.equal(commands.project(namedUndo).sets.length, 5);
    assert.deepEqual(progress(namedUndo), [[[0, 3], [0, 2]]]);
    const completed = await commitCommand(store, commands, { kind: 'log', metrics: { reps: 8 } }, 'manual', 'confirmed');
    await finishWorkout(store, completed, now(), 'manual');
    const finished = await store.listEvents();
    assert.equal(commands.project(finished), null);
    assert.deepEqual(progress(finished), [[[0, 3], [1, 2]]]);
    assert.equal(nextPlanDay(plan, finished), 1);
    const next = await startPlanDay(store, finished, plan.days[1], sessionClock);
    assert.notEqual(session.stream_id, next.stream_id);
    assert.equal(commands.project(await store.listEvents()).sets.length, 3);
    assert.deepEqual(progress(await store.listEvents()), [[[0, 3]], [[0, 3], [1, 2]]]);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('a concurrent workout start atomically rejects stale completion undo and finish writes', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const commands = makeWorkoutCommands(store, clock);
    await commands.execute(parseCommand({ text: 'bench press, 80 kg for 8' }, defaultExerciseCatalogue).intent,
      null, 'manual', 'confirmed');
    const activeSnapshot = await store.listEvents();
    const active = commands.project(activeSnapshot);
    const finish = { event_type: 'command', target_event_id: null, payload: { source: 'manual', operations: [
      { op: 'workout.update', name: active.workout.name, notes: '', started_at: active.workout.started_at,
        timezone: 'UTC', status: 'completed', ended_at: now() },
    ] } };
    await store.append(active.streamId, finish);
    let next;
    const interrupted = makeWorkoutCommands({ ...store,
      async append(stream, body, expectedCount) {
        // Simulate another tab committing after execute's snapshot, before append's transaction.
        next = await commands.execute(parseCommand({ text: 'start squat' }, defaultExerciseCatalogue).intent,
          null, 'manual', 'confirmed');
        return store.append(stream, body, expectedCount);
      },
    }, clock);
    await assert.rejects(interrupted.execute({ kind: 'undo', target: 'action' }, null, 'manual', 'confirmed'), /data changed/);
    const events = await store.listEvents();
    assert.equal(commands.project(events).streamId, next.stream_id);
    assert.equal(events.filter(event => event.event_type === 'undo').length, 0);
    await assert.rejects(store.append(active.streamId, finish, events.length - 1), /data changed/);
    await assert.rejects(finishWorkout(store, events, now(), 'manual', active.streamId), /active workout changed/);
    await assert.rejects(finishWorkout(store, activeSnapshot, now(), 'manual', active.streamId), /data changed/);
    assert.equal((await store.listEvents()).length, events.length);
  } finally { db.close(); }
});

test('a failed routine edit write rolls back every day and preserves the prior version', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    await savePlan(store, routinePreset('Upper / Lower', 'Rep range'), randomUUID, 'manual');
    const events = await store.listEvents();
    const [original] = savedPlans(events);
    const changed = editablePlan(original, defaultExerciseCatalogue);
    changed.name = 'Changed';
    const runAsync = db.runAsync;
    let inserts = 0;
    db.runAsync = (sql, params) => {
      if (/INSERT INTO events\b/i.test(sql) && ++inserts === 2) throw new Error('Simulated write failure');
      return runAsync(sql, params);
    };
    await assert.rejects(savePlan(store, changed, randomUUID, 'voice', original), /Simulated write failure/);
    assert.deepEqual(await store.listEvents(), events);
  } finally {
    db.close();
  }
});
test('applies the accepted migration, reopens durable data and replays correction, same again and undo', async () => {
  assert.equal(assets.migration, migration);
  const directory = await mkdtemp(join(tmpdir(), 'spotr-sqlite-'));
  let db = connect(join(directory, 'workout.db'));
  try {
    const store = await createStore(db, assets.migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = async text => commands.execute(parseCommand({ text }, defaultExerciseCatalogue).intent,
      commands.project(await store.listEvents()), 'manual', 'confirmed');
    const start = await run('start bench press');
    assert.ok(activityRows(await store.listEvents()).every(row => row.progress === null));
    const set = await run('60 kg for 8');
    const correction = await run('that was 7 reps');
    assert.equal(correction.payload.operations[0].corrects_event_id, set.id);
    assert.equal(correction.payload.operations[0].set.id, set.payload.operations[0].set.id);
    await run('same again');
    await run('undo');
    const undoCorrection = await run('undo');
    assert.equal(undoCorrection.target_event_id, correction.id);
    const before = await store.listEvents();
    assert.deepEqual(before.map(event => event.lamport), [1, 2, 3, 4, 5, 6]);
    assert.ok(before.every(event => event.owner_id === start.owner_id && event.device_id === start.device_id));
    assert.throws(() => db.execAsync('UPDATE events SET lamport = 100'), /append-only/);
    await assert.rejects(store.append(start.stream_id, { event_type: 'undo', target_event_id: randomUUID(), payload: {} }));
    db.close();
    db = connect(join(directory, 'workout.db'));
    const reopened = await createStore(db, assets.migration, randomUUID, now);
    assert.deepEqual(await reopened.listEvents(), before);
    const workout = commands.project([...before].reverse());
    assert.equal(workout?.sets.length, 1);
    assert.deepEqual(metricsFor(workout.sets[0].record), { reps: 8, weight: { value: 60, unit: 'kg' } });
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('a routine save rejects a stale event snapshot at the batch write', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    await savePlan(store, routinePreset('Upper / Lower', 'Rep range'), randomUUID, 'manual');
    const snapshot = await store.listEvents();
    const [original] = savedPlans(snapshot);
    const first = { ...editablePlan(original, defaultExerciseCatalogue), name: 'First edit' };
    const second = { ...first, name: 'Stale edit' };
    await savePlan(store, first, randomUUID, 'manual', original, snapshot.length);
    const committed = await store.listEvents();
    await assert.rejects(savePlan(store, second, randomUUID, 'manual', original, snapshot.length), /data changed/);
    assert.deepEqual(await store.listEvents(), committed);
    assert.equal(savedPlans(committed)[0].name, 'First edit');
  } finally { db.close(); }
});

test('committing uses corrections saved by another client since the last render', async () => {
  const first = connect(':memory:');
  try {
    const store = await createStore(first, migration, randomUUID, now);
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const commands = makeWorkoutCommands(store, clock);
    const otherCommands = makeWorkoutCommands(store, clock);
    const intent = text => parseCommand({ text }, defaultExerciseCatalogue).intent;
    await commitCommand(store, commands, intent('start bench press'), 'manual', 'confirmed');
    const before = await commitCommand(store, commands, intent('60 kg for 8'), 'manual', 'confirmed');
    const correction = await otherCommands.execute(intent('that was 7 reps'), otherCommands.project(before), 'manual', 'confirmed');
    const after = await commitCommand(store, commands, intent('correct 65 kg'), 'manual', 'confirmed');
    assert.equal(after.at(-1).payload.operations[0].corrects_event_id, correction.id);
    assert.deepEqual(metricsFor(commands.project(after).sets[0].record), { reps: 7, weight: { value: 65, unit: 'kg' } });
  } finally {
    first.close();
  }
});

test('persists imported targets and personal exercises without creating a workout', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-routines-'));
  const path = join(directory, 'workout.db');
  let db = connect(path);
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const routine = await hevyRoutine();
    assert.deepEqual(await store.listImportedRoutines(), []);
    const written = await store.importRoutines([routine, { ...routine, name: 'Second routine' }]);
    db.close();
    db = connect(path);
    const reopened = await createStore(db, migration, randomUUID, now);
    assert.deepEqual(await reopened.listImportedRoutines(), written);
    assert.equal(written[0].name, 'Second routine');
    const [bench, custom] = written[0].blocks;
    assert.equal(bench.exercise_id, defaultExerciseCatalogue.find(exercise => exercise.aliases.includes('flat bench')).id);
    assert.equal(bench.notes, 'Pause at the bottom.');
    assert.equal(bench.group_id, custom.group_id);
    assert.equal(written[0].sets[1].notes, '8–12 reps');
    assert.equal(written[0].sets[1].status, 'planned');
    assert.deepEqual(written[0].sets[1].actual, []);
    assert.deepEqual(written[0].sets[1].targets.map(({ code, value, unit }) => [code, value, unit]),
      [['weight', 60, 'kg'], ['rest', 90, 's']]);
    const exercises = await db.getAllAsync('SELECT id, name FROM exercises');
    assert.deepEqual(exercises.map(({ id, name }) => [id, name]), [[custom.exercise_id, custom.exercise_name]]);
    assert.equal(written[1].blocks[1].exercise_id, custom.exercise_id);
    const events = await reopened.listEvents();
    assert.deepEqual(events.map(event => [event.lamport, event.payload.source]), [[1, 'import'], [2, 'import']]);
    const commands = makeWorkoutCommands(reopened, { uuid: randomUUID, now, timezone: () => 'UTC' });
    assert.equal(commands.project(events), null);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('an import failure rolls back every routine and custom exercise in the batch', async () => {
  const db = connect(':memory:');
  try {
    const routine = await hevyRoutine();
    const store = await createStore(db, migration, randomUUID, now);
    await assert.rejects(store.importRoutines([routine, {
      ...routine, exercises: [{ name: ' ', notes: '', sets: [], superset: undefined }],
    }]), /CHECK constraint failed/);
    assert.deepEqual(await store.listEvents(), []);
    assert.deepEqual(await db.getAllAsync('SELECT id FROM exercises'), []);
    assert.deepEqual(await db.getAllAsync('SELECT id FROM streams'), []);
  } finally {
    db.close();
  }
});

test('routine imports do not displace workout events from the Activity list', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const workoutEvents = await commitCommand(store, commands,
      parseCommand({ text: 'start bench press' }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    const routine = await hevyRoutine();
    await store.importRoutines(Array.from({ length: 50 }, () => routine));
    const events = await store.listEvents();
    assert.equal(events.length, 51);
    assert.deepEqual(activityRows(events).map(row => row.event), workoutEvents);
    assert.deepEqual(activityRows(events.slice(1)), []);
  } finally {
    db.close();
  }
});

test('undo last set skips a newer exercise start and keeps plain undo unchanged', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = text => commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'manual', 'confirmed');
    await run('start bench press');
    const firstSet = (await run('60 kg for 8')).at(-1);
    const correction = (await run('that was 7 reps')).at(-1);
    const nextExercise = (await run('start squat')).at(-1);
    const afterCorrectionUndo = await run('undo last set');
    assert.equal(afterCorrectionUndo.at(-1).target_event_id, correction.id);
    assert.equal(commands.project(afterCorrectionUndo).blocks.length, 2);
    const afterSetUndo = await run('undo last set');
    assert.equal(afterSetUndo.at(-1).target_event_id, firstSet.id);
    assert.equal(commands.project(afterSetUndo).sets.length, 0);
    await assert.rejects(run('undo last set'), /no set to undo/);
    assert.equal((await run('undo')).at(-1).target_event_id, nextExercise.id);
  } finally {
    db.close();
  }
});

test('a named log starts or switches exercise atomically and reuses the matching active block', async () => {
  const db = connect(':memory:');
  try {
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
    const run = text => commitCommand(store, commands, parseCommand({ text }, defaultExerciseCatalogue).intent, 'voice', 'confirmed');
    const first = await run('bench press, eighty kilos, eight reps');
    const ops = first[0].payload.operations;
    assert.deepEqual(ops.map(op => op.op), ['workout.create', 'block.put', 'set.put']);
    const bench = ops[1].block;
    assert.equal(ops[2].set.block_id, bench.id);
    assert.deepEqual(metricsFor(ops[2].set), { reps: 8, weight: { value: 80, unit: 'kg' } });

    const second = (await run('bench press, 82.5 kg for 8')).at(-1);
    assert.deepEqual(second.payload.operations.map(op => op.op), ['set.put']);
    assert.equal(second.payload.operations[0].set.block_id, bench.id);

    const third = (await run('squat, 100 kg for 8')).at(-1);
    assert.deepEqual(third.payload.operations.map(op => op.op), ['block.put', 'set.put']);
    const squat = third.payload.operations[0].block;
    assert.notEqual(squat.exercise_id, bench.exercise_id);
    assert.equal(third.payload.operations[1].set.block_id, squat.id);
    assert.equal(commands.project(await store.listEvents()).activeBlock.id, squat.id);
    const undone = commands.project(await run('undo last set'));
    assert.deepEqual(undone.blocks.map(block => block.id), [bench.id, squat.id]);
    assert.equal(undone.sets.length, 2);
  } finally {
    db.close();
  }
});

test('the answer to "what are we training today?" picks the plan day and replaces the empty workout', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-greet-'));
  const db = connect(join(directory, 'workout.db'));
  try {
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, clock);
    const exercise = name => defaultExerciseCatalogue.find(candidate => candidate.name === name);
    await savePlan(store, { name: 'PPL', days: [
      { name: 'Push', exercises: [{ exercise: exercise('Barbell Bench Press - Medium Grip'), sets: 3, reps: 8 }] },
      { name: 'Pull', exercises: [{ exercise: exercise('Barbell Deadlift'), sets: 3, reps: 5 }] },
      { name: 'Legs', exercises: [{ exercise: exercise('Barbell Squat'), sets: 3, reps: 5 }] },
    ] }, randomUUID, 'voice');
    const [plan] = savedPlans(await store.listEvents());
    assert.deepEqual(plan.days.map(day => day.dayName), ['Push', 'Pull', 'Legs']);

    // "Hey Siri, start a Spotr workout" starts an empty workout first.
    const empty = await commitCommand(store, commands, { kind: 'start' }, 'manual', 'unreviewed');
    assert.equal(commands.project(empty).blocks.length, 0);

    for (const [answer, day] of [['legs', 2], ['Pull day.', 1], ["let's do push", 0], ['day two', 1], ['day 3', 2],
      ['the usual', 0], ["today's workout", 0], ['bench press 100 for 8', null], ['day 9', null]]) {
      assert.equal(planDayChoice(answer, plan, empty), day, answer);
    }

    await startPlanDay(store, empty, plan.days[2], { ...clock, now: now(), timezone: 'UTC' });
    const events = await store.listEvents();
    const projection = commands.project(events);
    assert.equal(projection.routineId, plan.days[2].routine_id);
    assert.equal(projection.blocks[0].exercise_name, 'Barbell Squat');
    assert.ok(commands.project(empty).streamId !== projection.streamId);
    // A plan day in progress is never replaced.
    await assert.rejects(startPlanDay(store, events, plan.days[0], { ...clock, now: now(), timezone: 'UTC' }), /active workout/);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('a free answer to the greeting names the workout by its focus', async () => {
  const { trainingFocus, renameWorkout } = await import('@spotr/domain');
  assert.equal(trainingFocus("We're doing push please"), 'Push');
  assert.equal(trainingFocus('legs today'), 'Legs');
  assert.equal(trainingFocus('upper body'), 'Upper Body');
  assert.equal(trainingFocus('Today'), null);
  const directory = await mkdtemp(join(tmpdir(), 'spotr-focus-'));
  const db = connect(join(directory, 'workout.db'));
  try {
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, clock);
    const events = await commitCommand(store, commands, { kind: 'start' }, 'manual', 'unreviewed');
    await renameWorkout(store, events, 'Push', 'voice');
    const projection = commands.project(await store.listEvents());
    assert.equal(projection.workout.name, 'Push');
    assert.equal(projection.workout.status, 'active');
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('"remove this workout" archives it so a fresh one can start', async () => {
  const { discardWorkout } = await import('@spotr/domain');
  const directory = await mkdtemp(join(tmpdir(), 'spotr-discard-'));
  const db = connect(join(directory, 'workout.db'));
  try {
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, clock);
    const events = await commitCommand(store, commands, { kind: 'start' }, 'manual', 'unreviewed');
    const first = commands.project(events).streamId;
    await discardWorkout(store, events, 'voice');
    assert.equal(commands.project(await store.listEvents())?.archived ?? true, true);
    const fresh = await commitCommand(store, commands, { kind: 'start' }, 'voice', 'unreviewed');
    assert.notEqual(commands.project(fresh).streamId, first);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('"bring back my last workout" restores the removed one in place of an empty new one', async () => {
  const { discardWorkout, restoreWorkout } = await import('@spotr/domain');
  const directory = await mkdtemp(join(tmpdir(), 'spotr-restore-'));
  const db = connect(join(directory, 'workout.db'));
  try {
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, clock);
    const bench = defaultExerciseCatalogue.find(exercise => exercise.name === 'Barbell Bench Press - Medium Grip');
    const events = await commitCommand(store, commands, { kind: 'log', exercise: bench, metrics: { reps: 8 } }, 'voice', 'unreviewed');
    const original = commands.project(events).streamId;
    await discardWorkout(store, events, 'voice');
    await commitCommand(store, commands, { kind: 'start' }, 'voice', 'unreviewed');
    assert.ok(await restoreWorkout(store, await store.listEvents(), 'voice'));
    const back = commands.project(await store.listEvents());
    assert.equal(back.streamId, original);
    assert.equal(back.sets.length, 1);
    assert.equal(await restoreWorkout(store, await store.listEvents(), 'voice'), null, 'nothing left to restore');
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('removing one exercise takes every visit and its sets; the day stays', async () => {
  const { removeExercise } = await import('@spotr/domain');
  const directory = await mkdtemp(join(tmpdir(), 'spotr-remove-'));
  const db = connect(join(directory, 'workout.db'));
  try {
    const clock = { uuid: randomUUID, now, timezone: () => 'UTC' };
    const store = await createStore(db, migration, randomUUID, now);
    const commands = makeWorkoutCommands(store, clock);
    const find = name => defaultExerciseCatalogue.find(exercise => exercise.name === name);
    const bench = find('Barbell Bench Press - Medium Grip');
    const squat = find('Barbell Squat');
    await commitCommand(store, commands, { kind: 'log', exercise: bench, metrics: { reps: 8 } }, 'voice', 'unreviewed');
    await commitCommand(store, commands, { kind: 'log', exercise: squat, metrics: { reps: 5 } }, 'voice', 'unreviewed');
    const events = await commitCommand(store, commands, { kind: 'log', exercise: bench, metrics: { reps: 6 } }, 'voice', 'unreviewed');
    assert.ok(await removeExercise(store, events, bench.id, 'voice'));
    const after = commands.project(await store.listEvents());
    assert.equal(after.workout.status, 'active');
    assert.deepEqual(after.blocks.map(block => block.exercise_id), [squat.id]);
    assert.equal(after.sets.length, 1);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});
