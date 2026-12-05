import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultExerciseCatalogue as catalogue, editablePlan, planConversation, routineConversation,
  routinePreset, routineSplits, routineStyles, savedPlans, savePlan,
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

test('each split produces a full routine with working range or failure sets and rest', async () => {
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
        assert.ok(day.blocks.every(block => block.restSeconds === 120));
        assert.equal(day.sets.length, day.blocks.length * (style === 'Failure' ? 2 : 3));
        assert.ok(day.sets.every(set => style === 'Failure' ? set.set_type === 'failure' && !set.targets.length :
          set.targets.some(item => item.code === 'reps' && item.value === 8) &&
          set.targets.some(item => item.code === 'reps_max' && item.value === 12)));
      }
    }
  }
});

test('the bot suggests a complete routine; rest choices do not swallow workout logging', () => {
  const suggestion = routineConversation('Suggest a PPL routine with two sets to failure', [], catalogue, null);
  assert.equal(suggestion.kind, 'preview');
  assert.match(suggestion.text, /Push:.*Pull:.*Legs:.*2 sets to failure.*120 seconds/);
  assert.equal(routineConversation('60 kg for 8', [], catalogue, suggestion.plan), null);
  assert.equal(routineConversation('move on to squat', [], catalogue, suggestion.plan), null);
  for (const [text, seconds] of [['one minute', 60], ['use default', 120], ['skip rest', undefined]]) {
    const reply = routineConversation(text, [], catalogue, suggestion.plan);
    assert.equal(reply.kind, 'save');
    assert.ok(reply.plan.days.every(day => day.exercises.every(item => item.restSeconds === seconds)));
  }
});

test('creating a complete plan in chat accepts ranges and failure targets', () => {
  const result = planConversation('Make a one-day plan with bench press 3x8-12 and squat two sets to failure', null, catalogue);
  assert.equal(result.kind, 'save');
  assert.deepEqual(result.plan.days[0].exercises.map(({ sets, reps, maxReps, failure }) => [sets, reps, maxReps, failure]),
    [[3, 8, 12, undefined], [2, undefined, undefined, true]]);
});

test('chat edits persist on the same routine streams and cover routine editor operations', async () => {
  const { store, uuid, events } = memory();
  await savePlan(store, planConversation('Make a one-day plan named Strength: day 1 bench press 3x8 and squat 3x8', null, catalogue).plan,
    uuid, 'manual');
  const [initial] = savedPlans(events);
  for (const command of [
    'Rename my routine to Lifts', 'Swap bench for dumbbell press', 'Add deadlift 2x5', 'Remove squat',
    'Add one set to dumbbell bench', 'Remove two sets from dumbbell bench', 'Change reps for dumbbell bench to eight to twelve',
    'Change rest for dumbbell bench to 90 seconds', 'Move deadlift to position one',
    'Add day Accessories with curl 2x10', 'Rename day two to Arms', 'Move day two to position one', 'Remove day one',
  ]) {
    const reply = routineConversation(command, savedPlans(events), catalogue, null);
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
