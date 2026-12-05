import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { buildCoachHistory, coachRequest, coachTarget, coachTargetText, currentWorkout,
  defaultExerciseCatalogue, estimatedOneRepMax, finishWorkout, makeWorkoutCommands, oneRepMaxEstimates,
  parseCommand, parseWorkingWeight, percentOneRepMax, repsAtLoad, rpeToRir, savedPlans, savePlan, startPlanDay,
  workingWeightText, workingWeightTooHigh } from '@spotr/domain';

const catalogue = defaultExerciseCatalogue;
const exercise = name => {
  const command = parseCommand({ text: `start ${name}` }, catalogue);
  assert.ok(command?.intent.exercise, name);
  return command.intent.exercise;
};

function fixture() {
  const events = [];
  const owner_id = randomUUID();
  const device_id = randomUUID();
  let timestamp = '2026-12-01T09:00:00.000Z';
  const clock = { uuid: randomUUID, now: () => timestamp, timezone: () => 'UTC' };
  const append = async (stream_id, body) => {
    const order = events.length + 1;
    const event = { ...body, stream_id, owner_id, device_id, id: randomUUID(), schema_version: 1,
      occurred_at: timestamp, lamport: order, device_sequence: order };
    events.push(event);
    return event;
  };
  const store = { listEvents: async () => events, append, appendBatch: batch => Promise.all(batch.map(({ streamId, body }) => append(streamId, body))) };
  const commands = makeWorkoutCommands(store, clock);
  return { events, clock, store, date: day => { timestamp = `2026-12-${day}T09:00:00.000Z`; },
    async finish() { await finishWorkout(store, events, timestamp, 'manual'); },
    run: text => commands.execute(parseCommand({ text }, catalogue).intent, currentWorkout(events), 'manual', 'confirmed') };
}

test('uses the most recent session for this exercise, not the last sets overall or the current session', async () => {
  const f = fixture();
  await f.run('start leg press');
  await f.run('60 kg for 7');
  await f.finish();
  f.date('02');
  await f.run('start leg press');
  await f.run('80 kg for 10');
  await f.run('80 kg for 9');
  await f.run('start squat');
  for (let i = 0; i < 55; i++) await f.run('40 kg for 12');
  await f.finish();
  f.date('03');
  await f.run('start leg press');
  await f.run('90 kg for 12');
  const history = buildCoachHistory(f.events, currentWorkout(f.events).streamId);
  assert.deepEqual(coachTarget(exercise('leg press'), history, 'kg'), { reps: 10, weight: { value: 80, unit: 'kg' } });
});

test('raises the load after all working sets reach the top, and honors corrected and undone sets', async () => {
  const f = fixture();
  const press = exercise('dumbbell floor press');
  await f.run('start dumbbell floor press');
  await f.run('50 lb for 12');
  await f.run('50 lb for 10');
  await f.run('that was 12 reps');
  await f.run('50 lb for 4');
  await f.run('undo last set');
  await f.finish();
  const history = buildCoachHistory(f.events);
  assert.deepEqual(coachTarget(press, history, 'lb'), { reps: 8, weight: { value: 55, unit: 'lb' } });
  assert.equal(coachTargetText(press, history, 'kg'), 'Aim for 24.95 kg × 8 reps.');
});

test('planned sets do not count as performance, and bodyweight sets progress by reps alone', async () => {
  const f = fixture();
  const press = exercise('chest press');
  const pushups = exercise('push ups');
  await savePlan(f.store, { name: 'Push', days: [{ name: 'A', exercises: [{ exercise: press, sets: 3, reps: 12 }] }] },
    randomUUID, 'manual');
  await startPlanDay(f.store, f.events, savedPlans(f.events)[0].days[0], { ...f.clock, now: f.clock.now(), timezone: 'UTC' });
  await f.run('start push ups');
  await f.run('12 reps');
  await f.finish();
  const history = buildCoachHistory(f.events);
  assert.equal(coachTargetText(press, history, 'kg'), 'No previous sets. Start light and log your first set.');
  assert.deepEqual(coachTarget(pushups, history, 'kg'), { reps: 13 });
  assert.equal(coachTargetText(exercise('running'), history, 'kg'), '');
});

test('a busy exercise recommends a similar movement with its own target, without borrowing the blocked load', async () => {
  const f = fixture();
  await f.run('start chest press');
  await f.run('75 kg for 12');
  await f.run('start dumbbell floor press');
  await f.run('20 kg for 9');
  await f.finish();
  const history = buildCoachHistory(f.events);
  const reply = coachRequest('The chest press machine is taken, but I can use dumbbells.', undefined, undefined, history, 'kg');
  assert.equal(reply.reply, 'Instead of Chest Press (Machine), try Dumbbell Floor Press: Aim for 20 kg × 10 reps.');
  assert.equal(reply.focus.id, exercise('chest press').id);
  assert.match(coachRequest('Actually, only cables are free', undefined, reply.focus, history, 'kg').reply, /try Cable Chest Press/);
  const bench = coachRequest('The bench is occupied', undefined, undefined, history, 'kg').reply;
  assert.match(bench, /Dumbbell Floor Press/);
  assert.doesNotMatch(bench.split(', try ')[1], /Bench/);
});

test('handles active-exercise equipment reports and avoids unrelated exercises or logging statements', async () => {
  const f = fixture();
  await f.run('start leg press');
  const active = currentWorkout(f.events).activeBlock;
  const history = buildCoachHistory(f.events, currentWorkout(f.events).streamId);
  assert.match(coachRequest('The machine is in use and I have a kettlebell', active, undefined, history, 'kg').reply,
    /don’t have a matching alternative/);
  assert.match(coachRequest('I only have dumbbells', active, undefined, history, 'kg').reply, /try Goblet Squat/);
  assert.doesNotMatch(coachRequest('The chest press is busy and I have dumbbells and a bench', active, undefined, history, 'kg').reply,
    /Barbell Bench Press/);
  assert.equal(coachRequest('I have just done 8 reps', active, undefined, history, 'kg'), undefined);
  const text = 'I have done 10 reps on leg press';
  assert.equal(coachRequest(text, active, undefined, history, 'kg'), undefined);
  assert.equal(parseCommand({ text }, catalogue).intent.kind, 'log');
  assert.equal(coachRequest('The machine is busy', undefined, undefined, history, 'kg').reply,
    'Which exercise do you need an alternative for?');
});

test('equipment coaching does not intercept a request to clarify multiple sets', () => {
  const text = 'Log 55 kg for 8 reps, the cable station is busy, log 50 kg for 10 reps';
  assert.equal(coachRequest(text, undefined, undefined, new Map(), 'kg'), undefined);
});

test('rep targets in questions and alternative requests do not log completed sets', async () => {
  const f = fixture();
  await f.run('start leg press');
  const active = currentWorkout(f.events).activeBlock;
  const history = buildCoachHistory(f.events);
  const text = 'The leg press is busy. What else can I do for 10 reps?';
  assert.equal(parseCommand({ text }, catalogue), null);
  assert.match(coachRequest(text, active, undefined, history, 'kg').reply, /Instead of Leg Press/);
  assert.match(coachRequest('For leg press, can I do 10 reps instead', active, undefined, history, 'kg').reply,
    /Instead of Leg Press/);
  for (const question of ['Can I do 10 reps on leg press', '10 reps on leg press?', 'Alternative to leg press for 10 reps']) {
    assert.equal(parseCommand({ text: question }, catalogue), null, question);
  }
  for (const log of ['I have done 10 reps on leg press', 'Could you log 10 reps on leg press?']) {
    assert.equal(parseCommand({ text: log }, catalogue)?.intent.kind, 'log', log);
  }
});

test('an alternative question mentioning a set count goes to coaching', () => {
  const text = 'The leg press is busy, what can I do for 3 sets?';
  assert.match(coachRequest(text, undefined, undefined, new Map(), 'kg')?.reply ?? '', /Instead of Leg Press/);
});

test('strength estimates anchor singles, bound rep extrapolation and account for reserve', () => {
  const estimates = oneRepMaxEstimates(100, 5);
  assert.equal(Object.keys(estimates).length, 6);
  assert.ok(Math.abs(estimates.epley - 116.67) < 0.01);
  assert.equal(estimates.brzycki, 112.5);
  assert.equal(estimatedOneRepMax(100, 1), 100);
  assert.equal(estimatedOneRepMax(100, 13), undefined);
  assert.ok(estimatedOneRepMax(100, 5, 2) > estimatedOneRepMax(100, 5));
  assert.equal(rpeToRir(8), 2);
  assert.equal(percentOneRepMax(6, 2), 80);
  assert.equal(repsAtLoad(80, 100, 2), 6);
  assert.equal(repsAtLoad(101, 100, 2), 0);
});

test('parses a working weight without logging and computes fewer reps for heavier loads', async () => {
  const f = fixture();
  const press = exercise('leg press');
  await f.run('start leg press');
  await f.run('55 kg for 11');
  const history = buildCoachHistory(f.events);
  const lighter = parseWorkingWeight('moving up to 60kg', 'lb');
  const heavier = parseWorkingWeight('set the working weight to 62.5kg at RPE 8', 'kg');
  assert.deepEqual(lighter, { weight: { value: 60, unit: 'kg' }, rir: 2 });
  assert.deepEqual(parseWorkingWeight('Set to twenty five on the stack.', 'lb'), { weight: { value: 25, unit: 'lb' }, rir: 2 });
  assert.equal(parseWorkingWeight('change weight to 25 kg for the last set', 'kg'), undefined);
  assert.equal(parseWorkingWeight('switch to dumbbell bench press', 'kg'), undefined);
  assert.equal(parseWorkingWeight('set to 25 kg for 8 reps', 'kg'), undefined);
  const reps = request => Number(/Aim for (\d+) reps/.exec(workingWeightText(press, request, history, 'kg'))?.[1]);
  assert.ok(reps(lighter) > reps(heavier));
  assert.match(workingWeightText(press, parseWorkingWeight('moving up to 100kg', 'kg'), history, 'kg'), /Try a lighter load/);
  assert.match(workingWeightText(press, lighter, buildCoachHistory([]), 'kg'), /No comparable sets/);
});

test('reduces load only after repeated misses at that load, and avoids oversized stack jumps', async () => {
  const f = fixture();
  const press = exercise('leg press');
  await f.run('start leg press');
  await f.run('80 kg for 7');
  await f.finish();
  assert.deepEqual(coachTarget(press, buildCoachHistory(f.events), 'kg'), { reps: 8, weight: { value: 80, unit: 'kg' } });
  f.date('02');
  await f.run('start leg press');
  await f.run('80 kg for 7');
  await f.finish();
  assert.deepEqual(coachTarget(press, buildCoachHistory(f.events), 'kg'), { reps: 8, weight: { value: 75, unit: 'kg' } });
  f.date('03');
  await f.run('start leg press');
  await f.run('20 kg for 12');
  await f.finish();
  assert.deepEqual(coachTarget(press, buildCoachHistory(f.events), 'kg'), { reps: 12, weight: { value: 20, unit: 'kg' } });
});

test('plain weight corrections still correct the last set, while explicit working weights target future sets', () => {
  const transcript = { text: 'change weight to 50 kg' };
  assert.equal(parseWorkingWeight(transcript.text, 'kg', true), undefined);
  assert.deepEqual(parseCommand(transcript, catalogue).intent, { kind: 'correct', metrics: { weight: { value: 50, unit: 'kg' } } });
  assert.deepEqual(parseWorkingWeight('change my working weight to 50 kg', 'kg', true)?.weight, { value: 50, unit: 'kg' });
});

test('switching to a named exercise with a number does not select a weight', () => {
  const text = "switch to Landmine 180's";
  assert.equal(parseWorkingWeight(text, 'kg'), undefined);
  assert.equal(parseCommand({ text }, catalogue).intent.exercise.name, "Landmine 180's");
  assert.equal(parseWorkingWeight('switch to Level 25 kg', 'kg'), undefined);
  assert.deepEqual(parseWorkingWeight('switch to twenty-five kilos', 'lb')?.weight, { value: 25, unit: 'kg' });
});

test('rejects extreme working weights with or without comparable history', async () => {
  const f = fixture();
  const press = exercise('leg press');
  const extreme = parseWorkingWeight('moving up to 9999kg', 'kg');
  assert.equal(workingWeightTooHigh(press, extreme, buildCoachHistory([])), true);
  assert.equal(workingWeightTooHigh(press, parseWorkingWeight('moving up to 3000 lbs', 'kg'), buildCoachHistory([])), true);
  await f.run('start leg press');
  await f.run('55 kg for 8');
  const history = buildCoachHistory(f.events);
  assert.equal(workingWeightTooHigh(press, parseWorkingWeight('moving up to 230 lbs', 'kg'), history), true);
  assert.equal(workingWeightTooHigh(press, parseWorkingWeight('moving up to 60 kg', 'kg'), history), false);
});

test('accepts natural requests to adjust future loads even after a completed set', () => {
  assert.deepEqual(parseWorkingWeight('Any chance we could bump the load to 32 kilos?', 'lb', true)?.weight, { value: 32, unit: 'kg' });
  for (const verb of ['raise', 'up', 'drop', 'lower']) {
    assert.deepEqual(parseWorkingWeight(`Could you ${verb} the weight to 40 lbs?`, 'kg', true)?.weight, { value: 40, unit: 'lb' });
  }
  assert.equal(parseWorkingWeight('Could you change the weight to 40 lbs?', 'kg', true), undefined);
  assert.equal(parseWorkingWeight("Could we switch to Landmine 180's?", 'kg', true), undefined);
});

test('equipment reports exclude a missing or occupied bench from alternatives', async () => {
  const f = fixture();
  await f.run('start chest press');
  const active = currentWorkout(f.events).activeBlock;
  const history = buildCoachHistory(f.events);
  for (const text of ['I only have dumbbells, no bench.', 'I can use dumbbells without a bench', 'I have dumbbells and the bench is taken']) {
    assert.equal(coachRequest(text, active, undefined, history, 'kg').reply,
      'Instead of Chest Press (Machine), try Dumbbell Floor Press.');
  }
  assert.equal(coachRequest('I can use cables but no bench', active, undefined, history, 'kg').reply,
    'Instead of Chest Press (Machine), try Cable Chest Press.');
});

test('occupied equipment does not hide free equipment in a coordinated list', async () => {
  const f = fixture();
  await f.run('start dumbbell floor press');
  await f.run('20 kg for 9');
  await f.finish();
  await f.run('start chest press');
  const state = currentWorkout(f.events);
  const history = buildCoachHistory(f.events, state.streamId);
  for (const text of [
    'The bench is occupied but dumbbells and a barbell are free.',
    'The bench is occupied and dumbbells and a barbell are free.',
    'Dumbbells and a barbell are free and the bench is occupied.',
    'No bench and dumbbells and a barbell are free.',
  ]) {
    assert.equal(coachRequest(text, state.activeBlock, undefined, history, 'kg')?.reply,
      'Instead of Chest Press (Machine), try Dumbbell Floor Press: Aim for 20 kg × 10 reps.', text);
  }
});

test('availability stated before a cable station stays separate from busy equipment', async () => {
  const f = fixture();
  await f.run('start chest press');
  const state = currentWorkout(f.events);
  const history = buildCoachHistory(f.events);
  for (const text of [
    'chest press is busy and the only thing available is a cable station',
    'the only thing available is a cable station and chest press is busy',
  ]) {
    assert.equal(coachRequest(text, state.activeBlock, undefined, history, 'kg')?.reply,
      'Instead of Chest Press (Machine), try Cable Chest Press.', text);
  }
});
