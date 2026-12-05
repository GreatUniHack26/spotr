import assert from 'node:assert/strict';
import test from 'node:test';
import {
  currentWorkout, defaultExerciseCatalogue as catalogue, editablePlan, parseCommand, planConversation, routineConversation,
  routinePreset, routineSplits, routineStyles, savedPlans, savePlan, startPlanDay,
} from '@spotr/domain';

function memory() {
  const events = [];
  let next = 0;
  const uuid = () => String(++next);
  const store = { appendBatch: async entries => entries.map(({ streamId, body }) => {
    const event = { ...body, id: uuid(), stream_id: streamId, lamport: events.length + 1 };
    events.push(event);
    return event;
  }) };
  return { events, store, uuid };
}

test('each split produces a full routine with working range or failure sets and rest off', async () => {
  for (const split of routineSplits) {
    for (const style of routineStyles) {
      const { store, uuid, events } = memory();
      const plan = routinePreset(split, style);
      assert.equal(plan.days.length, [1, 3, 2][routineSplits.indexOf(split)]);
      assert.ok(plan.days.every(day => day.exercises.length >= 4));
      await savePlan(store, plan, uuid, 'manual');
      const [saved] = savedPlans(events);
      assert.equal(saved.name, split);
      for (const day of saved.days) {
        assert.ok(day.blocks.every(block => block.restSeconds === undefined));
        assert.equal(day.sets.length, day.blocks.length * (style === 'Failure' ? 2 : 3));
        assert.ok(day.sets.every(set => style === 'Failure' ? set.set_type === 'failure' && !set.targets.length :
          set.targets.some(item => item.code === 'reps' && item.value === 8) &&
          set.targets.some(item => item.code === 'reps' && item.value === 12)));
      }
    }
  }
});

test('routine edits and workout start preserve chosen rest and leave default rest unset', async () => {
  const { store, uuid, events } = memory();
  const plan = { name: 'Strength', days: [{ name: 'Day 1', exercises: [
    { exercise: catalogue[0], sets: 1, reps: 8, restSeconds: 90 },
    { exercise: catalogue[1], sets: 1, reps: 8 },
  ] }] };
  await savePlan(store, plan, uuid, 'manual');
  const [saved] = savedPlans(JSON.parse(JSON.stringify(events)));
  const draft = editablePlan(saved, catalogue);
  assert.deepEqual(draft.days[0].exercises.map(item => item.restSeconds), [90, undefined]);
  draft.days[0].exercises[0].restSeconds = 0;
  draft.days[0].exercises[1].restSeconds = 600;
  await savePlan(store, draft, uuid, 'manual', saved);
  const [edited] = savedPlans(JSON.parse(JSON.stringify(events)));
  const append = async (streamId, body) => (await store.appendBatch([{ streamId, body }]))[0];
  const started = await startPlanDay({ append }, events, edited.days[0], {
    uuid, now: '2026-12-05T00:00:00Z', timezone: 'UTC',
  });
  assert.deepEqual(started.payload.operations[0].routine_snapshot.blocks.map(block => block.restSeconds), [undefined, 600]);
  assert.deepEqual([...currentWorkout(events).blocks.values()].map(block => block.restSeconds), [undefined, 600]);
});

test('adding a numbered day while drafting does not edit a saved routine', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, routinePreset('Full body', 'Rep range'), uuid, 'manual');
  const draft = planConversation('Create a one day plan called Strength', null, catalogue).draft;
  const text = 'Add day 1 with bench press 3x8';
  assert.equal(routineConversation(text, savedPlans(events), catalogue, null, true), null);
  const reply = planConversation(text, draft, catalogue);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.name, 'Strength');
  assert.equal(reply.plan.days[0].exercises[0].sets, 3);
});

test('a generic plan rename targets the open draft, not a saved routine', async () => {
  const plans = await renameFixture('Saved Strength');
  const draft = planConversation('Create a one day plan called New Strength', null, catalogue).draft;
  const text = 'Rename the plan to Morning Strength';
  assert.equal(routineConversation(text, plans, catalogue, null, true), null);
  assert.equal(planConversation(text, draft, catalogue).draft.name, 'Morning Strength');
  assert.equal(routineConversation('Rename routine Saved Strength to Evening Strength', plans, catalogue, null, true)?.plan.name, 'Evening Strength');
});

test('adding an exercise for eight reps defaults its planned sets and never logs a workout set', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, routinePreset('Full body', 'Rep range'), uuid, 'manual');
  const text = 'Add Incline Dumbbell Press for 8 reps';
  const reply = routineConversation(text, savedPlans(events), catalogue, null);
  assert.equal(reply?.kind, 'save');
  const added = reply.plan.days[0].exercises.at(-1);
  assert.deepEqual([added.exercise.name, added.sets, added.reps], ['Incline Dumbbell Press', 3, 8]);
  assert.equal(added.restSeconds, undefined);
  assert.equal(parseCommand({ text }, catalogue), null);
  assert.equal(routineConversation(text, [], catalogue, null)?.kind, 'say');
});

test('adding an exercise accepts to, on and in before a day target', async () => {
  const plans = await renameFixture('Strength');
  for (const preposition of ['to', 'on', 'in']) {
    const text = `add Incline Dumbbell Press ${preposition} day 1`;
    const reply = routineConversation(text, plans, catalogue, null);
    assert.equal(reply?.kind, 'save', text);
    assert.equal(reply.plan.days[0].exercises.at(-1).exercise.name, 'Incline Dumbbell Press');
    assert.deepEqual(reply.plan.days[1], editablePlan(plans[0], catalogue).days[1]);
  }
});

test('adding reps and weight without a routine target logs a workout set', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, routinePreset('Full body', 'Rep range'), uuid, 'manual');
  const plans = savedPlans(events);
  for (const text of ['Add 8 reps at 60 kg', 'Please add sixty kilos for eight reps']) {
    assert.equal(routineConversation(text, plans, catalogue, null), null);
    assert.deepEqual(parseCommand({ text }, catalogue)?.intent, { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } });
  }
  assert.equal(parseCommand({ text: 'Add moon jumps for 60 kg for 8 reps' }, catalogue), null);
  assert.equal(parseCommand({ text: 'Add 8 reps at 60 kg in routine Strength' }, catalogue), null);
  assert.equal(routineConversation('Add 8 reps at 60 kg in routine Full body', plans, catalogue, null)?.kind, 'say');
});

test('rep-only and named weighted add commands bypass routine editing', async () => {
  const plans = await renameFixture('Strength');
  for (const [text, weight, name] of [
    ['Add eight reps', undefined, undefined],
    ['Add 8 reps at 60 kg to bench press', { value: 60, unit: 'kg' }, 'Barbell Bench Press - Medium Grip'],
  ]) {
    assert.equal(routineConversation(text, plans, catalogue, null), null, text);
    const intent = parseCommand({ text }, catalogue)?.intent;
    assert.equal(intent?.kind, 'log', text);
    assert.equal(intent.metrics.reps, 8, text);
    assert.deepEqual(intent.metrics.weight, weight, text);
    assert.equal(intent.exercise?.name, name, text);
  }
});

test('adding a set with a routine reference edits planned sets and never logs a completed set', async () => {
  const { store, uuid, events } = memory();
  const { plan } = planConversation('Make a one day plan called Strength: bench press 3x8', null, catalogue);
  await savePlan(store, plan, uuid, 'manual');
  const plans = savedPlans(events);
  for (const target of ['in my routine', 'to my routine', 'from my routine', 'in routine Strength', 'in my plan']) {
    const text = `Add a set of 8 reps to bench press ${target}`;
    assert.equal(parseCommand({ text }, catalogue), null, text);
    const reply = routineConversation(text, plans, catalogue, null);
    assert.equal(reply?.kind, 'save', text);
    assert.equal(reply.plan.days[0].exercises[0].sets, 4, text);
    assert.equal(reply.plan.days[0].exercises[0].reps, 8, text);
  }
  assert.equal(parseCommand({ text: 'Add a set of 8 reps to bench press' }, catalogue)?.intent.kind, 'log');
});

test('a single set with no routine reference logs for spoken and typed counts', async () => {
  const { store, uuid, events } = memory();
  const { plan } = planConversation('Make a one day plan called Strength: bench press 3x8', null, catalogue);
  await savePlan(store, plan, uuid, 'manual');
  const plans = savedPlans(events);
  for (const [count, reps] of [['one', '8'], ['a', 'eight'], ['1', '8']]) {
    const text = `Add ${count} set of ${reps} reps to bench press`;
    const words = text.split(' ').map(word => ({ text: word, confidence: word === reps ? 91 : 61 }));
    assert.equal(routineConversation(text, plans, catalogue, null), null, text);
    const command = parseCommand({ text, words }, catalogue);
    assert.equal(command?.intent.kind, 'log', text);
    assert.equal(command.intent.metrics.reps, 8, text);
    assert.equal(command.confidence.reps, 91, text);
    const edit = routineConversation(`${text} in my routine`, plans, catalogue, null);
    assert.equal(edit?.kind, 'save', text);
    assert.equal(edit.plan.days[0].exercises[0].sets, 4, text);
  }
  assert.equal(parseCommand({ text: 'Add two sets of eight reps to bench press' }, catalogue), null);
});

test('renaming resolves the selector and preserves the full new name', async () => {
  const { store, uuid, events } = memory();
  for (const name of ['2026', 'Back to Basics']) {
    const { plan } = planConversation(`Make a one day plan called ${name}: bench press 3x8`, null, catalogue);
    await savePlan(store, plan, uuid, 'manual');
  }
  const plans = savedPlans(events);
  const named = plans.find(plan => plan.name === '2026');
  const sole = routineConversation('Rename routine to My Routine', [named], catalogue, null);
  assert.equal(sole?.kind, 'save');
  assert.equal(sole.plan.name, 'My Routine');
  for (const [selector, name, prior] of [
    ['2026', 'Summer Routine 2026', '2026'],
    ['routine 2026', 'Training in Routine 2027', '2026'],
    ['Back to Basics', 'Autumn Routine', 'Back to Basics'],
  ]) {
    const reply = routineConversation(`Rename ${selector} to ${name}`, plans, catalogue, null);
    assert.equal(reply?.kind, 'save', selector);
    assert.equal(reply.plan.name, name);
    assert.equal(reply.prior.name, prior);
  }
  const day = routineConversation('Rename day one in routine 2026 to My Routine', plans, catalogue, null);
  assert.equal(day?.kind, 'save');
  assert.equal(day.prior.name, '2026');
  assert.equal(day.plan.days[0].name, 'My Routine');
});

test('the first to after a valid rename selector preserves later to words', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, { ...routinePreset('Upper / Lower', 'Rep range'), name: 'Strength' }, uuid, 'manual');
  const plans = savedPlans(events);
  const routine = routineConversation('Rename Strength to Back to Basics', plans, catalogue, null);
  assert.equal(routine?.kind, 'save');
  assert.equal(routine.plan.name, 'Back to Basics');
  const day = routineConversation('Rename day 1 to Back to Basics', plans, catalogue, null);
  assert.equal(day?.kind, 'save');
  assert.equal(day.plan.days[0].name, 'Back to Basics');
  const namedDay = routineConversation(`Rename ${plans[0].days[0].dayName} to Push to Pull`, plans, catalogue, null);
  assert.equal(namedDay?.kind, 'save');
  assert.equal(namedDay.plan.days[0].name, 'Push to Pull');
});

test('renaming strips an explicit trailing routine selector before taking the new name', async () => {
  const { store, uuid, events } = memory();
  for (const name of ['Strength', 'Power']) {
    await savePlan(store, { ...routinePreset('Upper / Lower', 'Rep range'), name }, uuid, 'manual');
  }
  const plans = savedPlans(events);
  for (const suffix of ['in routine Strength', 'for plan Strength', 'from routine Strength']) {
    const day = routineConversation(`Rename day one to Heavy Push ${suffix}`, plans, catalogue, null);
    assert.equal(day?.kind, 'save', suffix);
    assert.equal(day.prior.name, 'Strength');
    assert.equal(day.plan.days[0].name, 'Heavy Push');
  }
  const routine = routineConversation('Rename routine to Summer in routine Strength', plans, catalogue, null);
  assert.equal(routine?.kind, 'save');
  assert.equal(routine.prior.name, 'Strength');
  assert.equal(routine.plan.name, 'Summer');
});

test('rename comparisons ignore case and trailing punctuation and new names are trimmed', async () => {
  const { store, uuid, events } = memory();
  const plan = routinePreset('Upper / Lower', 'Rep range');
  plan.name = 'Strength!';
  plan.days[0].name = 'Upper!';
  await savePlan(store, plan, uuid, 'manual');
  const plans = savedPlans(events);
  const routine = routineConversation('Rename sTrEnGtH? to Summer! ', plans, catalogue, null);
  assert.equal(routine?.kind, 'save');
  assert.equal(routine.plan.name, 'Summer');
  const day = routineConversation('Rename day uPpEr. to Heavy Push?! in plan strength. ', plans, catalogue, null);
  assert.equal(day?.kind, 'save');
  assert.equal(day.plan.days[0].name, 'Heavy Push');
});

async function renameFixture(...names) {
  const { store, uuid, events } = memory();
  for (const name of names) {
    await savePlan(store, { ...routinePreset('Upper / Lower', 'Rep range'), name }, uuid, 'manual');
  }
  return savedPlans(events);
}

test('rename grammar preserves Back to Basics after a plan selector', async () => {
  const plans = await renameFixture('Strength');
  for (const selector of ['plan', 'my plan Strength']) {
    const reply = routineConversation(`Rename ${selector} to Back to Basics`, plans, catalogue, null);
    assert.equal(reply?.kind, 'save', selector);
    assert.equal(reply.plan.name, 'Back to Basics');
  }
});

test('rename grammar gives an explicit day selector priority over a routine named Day 1', async () => {
  const plans = await renameFixture('Day 1');
  const reply = routineConversation('Rename day 1 to Heavy Push', plans, catalogue, null);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.name, 'Day 1');
  assert.equal(reply.plan.days[0].name, 'Heavy Push');
});

test('rename grammar asks for clarification rather than falling back after an unknown scope', async () => {
  const plans = await renameFixture('Strength');
  const namedDay = { ...plans[0], days: [{ ...plans[0].days[0], dayName: 'one in routine Missing' }, plans[0].days[1]] };
  const reply = routineConversation('Rename day one in routine Missing to Heavy Push', [namedDay], catalogue, null);
  assert.equal(reply?.kind, 'say');
  assert.match(reply.text, /which routine/i);
  const unmatched = routineConversation('Rename day Unknown to Heavy Push', plans, catalogue, null);
  assert.equal(unmatched?.kind, 'say');
  assert.match(unmatched.text, /which day/i);
});

test('rename grammar accepts possessive scopes containing to', async () => {
  const plans = await renameFixture('Back to Basics', 'Strength');
  const reply = routineConversation('Rename day one in my routine Back to Basics to Heavy Push', plans, catalogue, null);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.prior.name, 'Back to Basics');
  assert.equal(reply.plan.days[0].name, 'Heavy Push');
});

test('rename grammar preserves routine-looking text in the replacement name', async () => {
  const plans = await renameFixture('Strength', '2027');
  const routine = routineConversation('Rename Strength to Training in Routine 2027.', plans, catalogue, null);
  assert.equal(routine?.kind, 'save');
  assert.equal(routine.prior.name, 'Strength');
  assert.equal(routine.plan.name, 'Training in Routine 2027');
  const day = routineConversation('Rename day one in routine Strength to Training in Routine 2027.', plans, catalogue, null);
  assert.equal(day?.kind, 'save');
  assert.equal(day.prior.name, 'Strength');
  assert.equal(day.plan.days[0].name, 'Training in Routine 2027');
});

test('trailing scopes override already-resolved numbered days', async () => {
  const plans = await renameFixture('Strength', '2027');
  const strength = plans.find(plan => plan.name === 'Strength');
  const reply = routineConversation('Rename day one to Heavy Push from my plan Strength.', [strength], catalogue, null);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.prior.name, 'Strength');
  assert.equal(reply.plan.days[0].name, 'Heavy Push');
  const literal = routineConversation('Rename day one to Training in Routine 2027', [strength], catalogue, null);
  assert.equal(literal?.kind, 'save');
  assert.equal(literal.plan.days[0].name, 'Training in Routine 2027');
});

test('trailing scopes apply to bare day names and never fall back to another routine', async () => {
  const plans = await renameFixture('Strength', 'Power');
  const strength = plans.find(plan => plan.name === 'Strength');
  const power = plans.find(plan => plan.name === 'Power');
  const dayName = strength.days[0].dayName;
  const reply = routineConversation(`Rename ${dayName} to Heavy Push in routine Strength`, [strength], catalogue, null);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.days[0].name, 'Heavy Push');
  const withoutDay = { ...strength, days: strength.days.slice(1) };
  const missing = routineConversation(`Rename ${dayName} to Heavy Push in routine Strength`, [withoutDay, power], catalogue, null);
  assert.equal(missing?.kind, 'say');
  assert.match(missing.text, /which day/i);
});

test('removing saved days and exercises requires explicit confirmation first', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, routinePreset('Upper / Lower', 'Rep range'), uuid, 'manual');
  const plans = savedPlans(events);
  const exercise = plans[0].days[0].blocks[0].exercise_name;
  for (const [command, name] of [['Remove day one', plans[0].days[0].dayName], [`Remove ${exercise} on day one`, exercise]]) {
    const pending = routineConversation(command, plans, catalogue, null);
    assert.equal(pending?.kind, 'confirm');
    assert.ok(pending.text.includes(name));
    assert.deepEqual(savedPlans(events), plans);
    assert.equal(routineConversation('discard', plans, catalogue, null, false, pending)?.kind, 'discard');
    assert.equal(routineConversation('maybe', plans, catalogue, null, false, pending)?.kind, 'say');
    assert.equal(routineConversation('start bench press', plans, catalogue, null, false, pending), null);
    assert.equal(routineConversation('confirm', plans, catalogue, null, false, pending)?.kind, 'save');
  }
});

test('rep range targets use the repetition definition, never the heart-rate definition', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, routinePreset('Full body', 'Rep range'), uuid, 'manual');
  const [lower, upper] = savedPlans(events)[0].days[0].sets[0].targets;
  assert.equal(lower.measurement_id, upper.measurement_id);
  assert.equal(upper.code, 'reps');
  assert.equal(upper.value, 12);
});

test('the bot suggests a complete routine; rest choices do not swallow workout logging', () => {
  const suggestion = routineConversation('Suggest a PPL routine with two sets to failure', [], catalogue, null);
  assert.equal(suggestion.kind, 'preview');
  assert.match(suggestion.text, /Push:.*Pull:.*Legs:.*2 sets to failure.*Rest is off by default/);
  assert.equal(routineConversation('60 kg for 8', [], catalogue, suggestion.plan), null);
  assert.equal(routineConversation('move on to squat', [], catalogue, suggestion.plan), null);
  for (const [text, seconds] of [['one minute', 60], ['rest for ninety seconds', 90], ['use default', undefined], ['skip rest', undefined]]) {
    const reply = routineConversation(text, [], catalogue, suggestion.plan);
    assert.equal(reply.kind, 'save');
    assert.ok(reply.plan.days.every(day => day.exercises.every(item => item.restSeconds === seconds)));
  }
});

test('the spoken style and rest follow-ups update a suggested routine before saving', () => {
  const turn = (text, preview = null) => routineConversation(text, [], catalogue, preview);
  const suggestion = turn('Suggest an upper lower routine');
  assert.match(suggestion.text, /two sets to failure/);
  const failure = turn('Use two sets to failure', suggestion.plan);
  assert.equal(failure.kind, 'preview');
  assert.ok(failure.plan.days.every(day => day.exercises.every(item => item.failure && item.sets === 2)));
  const range = turn('Make it three sets of eight to twelve reps', failure.plan);
  assert.equal(range.kind, 'preview');
  const save = turn('Rest for ninety seconds', range.plan);
  assert.equal(save.kind, 'save');
  assert.deepEqual(save.plan.days.map(day => day.exercises.map(item => item.exercise.id)),
    suggestion.plan.days.map(day => day.exercises.map(item => item.exercise.id)));
  assert.ok(save.plan.days.every(day => day.exercises.every(item =>
    item.restSeconds === 90 && item.sets === 3 && item.reps === 8 && item.maxReps === 12 && !item.failure)));
});

test('creating a complete plan in chat accepts ranges and failure targets', () => {
  const result = planConversation('Make a one-day plan with bench press 3x8-12 and squat two sets to failure', null, catalogue);
  assert.equal(result.kind, 'save');
  assert.deepEqual(result.plan.days[0].exercises.map(({ sets, reps, maxReps, failure }) => [sets, reps, maxReps, failure]),
    [[3, 8, 12, undefined], [2, undefined, undefined, true]]);
});

test('routine edit sources resolve aliases and partial names within the targeted day or routine', async () => {
  const { store, uuid, events } = memory();
  const exercise = (name, aliases = []) => ({ id: name, name, category: 'strength', aliases });
  const bench = exercise('Bench Press');
  const squat = exercise('Barbell Back Squat', ['back lift']);
  const frontSquat = exercise('Barbell Front Squat');
  const curl = exercise('Cable Curl');
  const exercises = [...catalogue, bench, squat, frontSquat, curl];
  const day = (name, ...items) => ({ name, exercises: items.map(exercise => ({ exercise, sets: 3, reps: 8 })) });
  await savePlan(store, { name: 'Strength', days: [day('Upper', bench), day('Lower', squat, curl)] }, uuid, 'manual');
  const plans = savedPlans(events);
  const edit = text => routineConversation(text, plans, exercises, null);
  const rest = edit('set rest to 90 seconds for squat');
  assert.equal(rest?.kind, 'save');
  assert.equal(rest.plan.days[1].exercises[0].restSeconds, 90);
  assert.equal(rest.plan.days[1].exercises[1].restSeconds, undefined);

  for (const [text, property, expected] of [
    ['Set sets for squat to 4', 'sets', 4],
    ['Change reps for back lift to 12 in day 2', 'reps', 12],
    ['Add one set to squat in routine Strength', 'sets', 4],
  ]) {
    const reply = edit(text);
    assert.equal(reply?.kind, 'save', text);
    assert.equal(reply.plan.days[1].exercises[0][property], expected);
  }
  const removal = edit('Remove cable');
  assert.equal(removal?.kind, 'confirm');
  assert.deepEqual(removal.plan.days[1].exercises.map(item => item.exercise.name), [squat.name]);
  const swap = edit('Swap bench for Incline Dumbbell Press');
  assert.equal(swap?.kind, 'save');
  assert.equal(swap.plan.days[0].exercises[0].exercise.name, 'Incline Dumbbell Press');

  await savePlan(store, { name: 'Strength', days: [day('Upper', bench, frontSquat), day('Lower', squat, curl)] }, uuid, 'manual', plans[0]);
  const updated = savedPlans(events);
  const ambiguous = routineConversation('Set rest to 90 seconds for squat', updated, exercises, null);
  assert.equal(ambiguous?.kind, 'say');
  assert.match(ambiguous.text, /which exercise/i);
  assert.match(ambiguous.text, /Barbell Front Squat.*Upper.*Barbell Back Squat.*Lower/i);
  const scoped = routineConversation('Set rest to 90 seconds for squat on day 2', updated, exercises, null);
  assert.equal(scoped?.kind, 'save');
  assert.equal(scoped.plan.days[1].exercises[0].restSeconds, 90);
});

test('routine exercise matches rank exact aliases and fewer extra modifiers, and ask on ties', async () => {
  const { store, uuid, events } = memory();
  const names = ['Dumbbell Bench Press', 'Incline Dumbbell Press', 'Decline Dumbbell Bench Press'];
  const exercises = names.map(name => ({ exercise: catalogue.find(item => item.name === name), sets: 3, reps: 8 }));
  await savePlan(store, { name: 'Strength', days: [{ name: 'Push', exercises }, { name: 'Variants', exercises: exercises.slice(1) }] }, uuid, 'manual');
  const plans = savedPlans(events);
  for (const query of ['dumbbell press', 'press dumbbell', 'db bench']) {
    const reply = routineConversation(`Set rest for ${query} to 90 seconds on day 1`, plans, catalogue, null);
    assert.equal(reply?.kind, 'save', query);
    assert.deepEqual(reply.plan.days[0].exercises.map(item => item.restSeconds), [90, undefined, undefined], query);
  }
  const tie = routineConversation('Set rest for press dumbbell to 90 seconds on day 2', plans, catalogue, null);
  assert.equal(tie?.kind, 'say');
  assert.match(tie.text, /Which exercise\?.*Incline Dumbbell Press.*Decline Dumbbell Bench Press/);
});

test('routine exercise phrase matches outrank unordered tokens before modifiers break ties', async () => {
  const { store, uuid, events } = memory();
  const exercises = [
    { id: 'bench-squat-press', name: 'Barbell Bench Squat Press', category: 'strength', aliases: [] },
    { id: 'close-grip-press', name: 'Close-Grip Bench Press', category: 'strength', aliases: ['barbell bench'] },
  ];
  await savePlan(store, { name: 'Strength', days: [{ name: 'Push',
    exercises: exercises.map(exercise => ({ exercise, sets: 3, reps: 8 })),
  }] }, uuid, 'manual');
  for (const query of ['bench press', 'barbell bench']) {
    const reply = routineConversation(`Set rest for ${query} to 90 seconds`, savedPlans(events), exercises, null);
    assert.equal(reply?.kind, 'save', query);
    assert.deepEqual(reply.plan.days[0].exercises.map(item => item.restSeconds), [undefined, 90], query);
  }
});

test('routine edit exercise references ignore leading and trailing politeness', async () => {
  const plans = await renameFixture('Strength');
  const edit = text => routineConversation(text, plans, catalogue, null);
  for (const text of ['Remove Seated Cable Rows please', 'Please, remove Seated Cable Rows now, thank you.']) {
    const reply = edit(text);
    assert.equal(reply?.kind, 'confirm', text);
    assert.match(reply.text, /Remove Seated Cable Rows/);
    assert.ok(!reply.plan.days[0].exercises.some(item => item.exercise.name === 'Seated Cable Rows'));
  }
  const rest = edit('Set rest for please Seated Cable Rows to 90 seconds for me');
  assert.equal(rest?.kind, 'save');
  assert.equal(rest.plan.days[0].exercises.find(item => item.exercise.name === 'Seated Cable Rows').restSeconds, 90);
  const swap = edit('Swap Seated Cable Rows please for please Incline Dumbbell Press thanks');
  assert.equal(swap?.kind, 'save');
  assert.ok(swap.plan.days[0].exercises.some(item => item.exercise.name === 'Incline Dumbbell Press'));
  const add = edit('Please, add Incline Dumbbell Press to day 1, thank you');
  assert.equal(add?.kind, 'save');
  assert.equal(add.plan.days[0].exercises.at(-1).exercise.name, 'Incline Dumbbell Press');
});

test('existing routine and exercise names are tried before removing fillers', async () => {
  const { store, uuid, events } = memory();
  const exercises = ['Cable Row', 'Cable Row for Me', 'Cable Curl', 'Cable Curl Please'].map(name =>
    ({ id: name, name, category: 'strength', aliases: [] }));
  const [row, personalRow, , personalCurl] = exercises;
  for (const name of ['Strength', 'Strength for Me']) {
    await savePlan(store, { name, days: [{ name: 'Upper',
      exercises: [row, personalRow].map(exercise => ({ exercise, sets: 3, reps: 8 })),
    }] }, uuid, 'manual');
  }
  const plans = savedPlans(events);
  const edit = text => routineConversation(text, plans, exercises, null);
  for (const suffix of ['', ' please']) {
    const rest = edit(`Set rest to 90 seconds for Cable Row for Me in routine Strength for Me${suffix}`);
    assert.equal(rest?.kind, 'save', suffix);
    assert.equal(rest.prior.name, 'Strength for Me');
    assert.deepEqual(rest.plan.days[0].exercises.map(item => item.restSeconds), [undefined, 90]);
  }
  const removal = edit('Remove Cable Row for Me please in routine Strength');
  assert.equal(removal?.kind, 'confirm');
  assert.deepEqual(removal.plan.days[0].exercises.map(item => item.exercise.name), [row.name]);
  const swap = edit('Swap Cable Row for Me for Cable Curl Please in routine Strength');
  assert.equal(swap?.kind, 'save');
  assert.deepEqual(swap.plan.days[0].exercises.map(item => item.exercise.name), [row.name, personalCurl.name]);
});

test('swap resolves both exercises with the ranked matcher and aliases', async () => {
  const { store, uuid, events } = memory();
  const exercises = [
    { id: 'bench', name: 'Bench Press', category: 'strength', aliases: ['bench'] },
    { id: 'row', name: 'Seated Cable Rows', category: 'strength', aliases: ['seated row'] },
  ];
  await savePlan(store, { name: 'Strength', days: exercises.map(exercise => ({
    name: exercise.name, exercises: [{ exercise, sets: 3, reps: 8 }],
  })) }, uuid, 'manual');
  const plans = savedPlans(events);
  const edit = text => routineConversation(text, plans, exercises, null);
  const source = edit('Swap barbell bench press for seated row on day 1');
  assert.equal(source?.kind, 'save');
  assert.equal(source.plan.days[0].exercises[0].exercise.name, 'Seated Cable Rows');
  const target = edit('Swap seated row for barbell bench press on day 2');
  assert.equal(target?.kind, 'save');
  assert.equal(target.plan.days[1].exercises[0].exercise.name, 'Bench Press');
  const partial = edit('Swap bench for cable rows on day 1');
  assert.equal(partial?.kind, 'save');
  assert.equal(partial.plan.days[0].exercises[0].exercise.name, 'Seated Cable Rows');
});

test('chat edits persist on the same routine streams and cover routine editor operations', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, planConversation('Make a one-day plan named Strength: day 1 bench press 3x8 and squat 3x8', null, catalogue).plan,
    uuid, 'manual');
  const [initial] = savedPlans(events);
  for (const command of [
    'Rename my routine to Lifts', 'Swap bench for dumbbell press', 'Add deadlift two sets of five reps', 'Remove squat',
    'Add one set to dumbbell bench', 'Remove two sets from dumbbell bench', 'Change reps for dumbbell bench to eight to twelve',
    'Change rest for dumbbell bench to ninety seconds', 'Move deadlift to position one',
    'Add day Accessories with curl 2x10', 'Add leg press two sets to failure on day two', 'Rename day two to Arms',
    'Move day two to position one', 'Remove day one',
  ]) {
    const plans = savedPlans(events);
    const request = routineConversation(command, plans, catalogue, null);
    const reply = request?.kind === 'confirm' ? routineConversation('confirm', plans, catalogue, null, false, request) : request;
    assert.equal(reply?.kind, 'save', command);
    await savePlan(store, reply.plan, uuid, 'voice', reply.prior);
  }
  const [updated] = savedPlans(events);
  assert.equal(updated.id, initial.id);
  assert.equal(updated.days.length, 1);
  assert.equal(updated.days[0].routine_id, initial.days[0].routine_id);
  assert.equal(updated.name, 'Lifts');
  const [deadlift, press] = editablePlan(updated, catalogue).days[0].exercises;
  assert.match(deadlift.exercise.name, /Deadlift/);
  assert.equal(press.exercise.name, 'Dumbbell Bench Press');
  assert.deepEqual([press.sets, press.reps, press.maxReps, press.restSeconds], [2, 8, 12, 90]);
});
