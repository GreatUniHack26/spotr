import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue, parseCommand, planAction, planConversation, savedPlans, savePlan } from '@spotr/domain';

const turn = (text, draft = null) => planConversation(text, draft, defaultExerciseCatalogue);

test('imported notes do not identify a saved plan', async () => {
  const { plan } = turn('Create a one day plan with bench press 3x8');
  let sequence = 0;
  const [event] = await savePlan({ appendBatch: entries => entries.map(({ streamId, body }) => ({
    ...body, stream_id: streamId, id: 'saved', lamport: 1,
  })) }, plan, () => String(++sequence), 'manual');
  const imported = { ...event, stream_id: 'imported', id: 'imported', lamport: 2,
    payload: { ...event.payload, source: 'import' } };
  assert.deepEqual(savedPlans([event, imported]).flatMap(item => item.days.map(day => day.routine_id)), [event.stream_id]);
});

test('creates a named multi-day plan from one typed message or spoken numbers', () => {
  const reply = turn('Could you build a two-day workout plan called Strength: Day one bench press five by five and day two squat 3 sets of 8?');
  assert.equal(reply.kind, 'save');
  assert.equal(reply.plan.name, 'Strength');
  assert.deepEqual(reply.plan.days.map(day => [day.name, ...day.exercises.map(item => [item.sets, item.reps])]),
    [['Day 1', [5, 5]], ['Day 2', [3, 8]]]);
});

test('collects missing days, exercises, and targets over several turns', () => {
  let reply = turn("I'd like a workout plan.");
  assert.match(reply.prompt, /How many days/);
  reply = turn('I can train two days a week', reply.draft);
  assert.match(reply.prompt, /exercises.*Day 1/);
  reply = turn('On Monday bench press and squat', reply.draft);
  assert.match(reply.prompt, /sets and reps.*Monday/);
  reply = turn('Three sets of eight for each', reply.draft);
  assert.match(reply.prompt, /exercises.*Day 2/);
  reply = turn('Friday deadlift five by five', reply.draft);
  assert.equal(reply.kind, 'save');
  assert.deepEqual(reply.plan.days.map(day => [day.name, day.exercises.length]), [['Monday', 2], ['Friday', 1]]);
});

test('unknown exercises must be clarified, and unrelated logging or negated requests stay outside planning', () => {
  const draft = turn('Create a one day plan with moon jumps 3x8 and bench press 3x8');
  assert.match(draft.prompt, /moon jumps/);
  assert.match(turn('3x8', draft.draft).prompt, /moon jumps/);
  assert.equal(turn('squat 3x8', draft.draft).kind, 'save');
  assert.equal(turn('log 60 kg for 8', draft.draft), null);
  assert.equal(turn("don't create a plan"), null);
  assert.equal(turn('never mind', draft.draft).kind, 'cancel');
});

test('recognizes starts and finishes without intercepting plain logging requests', () => {
  assert.equal(planAction("Let's start today's workout").kind, 'start');
  assert.equal(planAction('start day two').index, 1);
  assert.equal(planAction('begin my Friday workout').label, 'friday');
  assert.equal(planAction('finish this workout').kind, 'finish');
  assert.equal(planAction("don't start the next session"), null);
  assert.equal(planAction('start bench press'), null);
});

for (const text of ["I didn't finish my workout", 'How do I finish this workout?']) {
  test(`does not finish a workout in response to "${text}"`, () => {
    assert.equal(planAction(text), null);
    assert.deepEqual(planAction('Could you please finish my workout?'), { kind: 'finish' });
  });
}

for (const text of ['finish workout', '60 kg for 8']) {
  test(`defers "${text}" to workout handling while a plan draft is open`, () => {
    const initial = turn('Create a one day plan with bench press');
    assert.equal(initial.kind, 'ask');
    assert.equal(turn(text, initial.draft), null);
    assert.equal(planAction(text)?.kind ?? parseCommand({ text }, defaultExerciseCatalogue)?.intent.kind,
      text === 'finish workout' ? 'finish' : 'log');
    assert.equal(turn('3x8', initial.draft).kind, 'save');
  });
}

for (const [text, reps] of [['three sets and eight reps', 8], ['three sets of fifteen', 15]]) {
  test(`accepts the spoken target "${text}"`, () => {
    const initial = turn('Create a one day plan with bench press');
    assert.equal(initial.kind, 'ask');
    const reply = turn(text, initial.draft);
    assert.equal(reply.kind, 'save');
    assert.deepEqual(reply.plan.days[0].exercises.map(item => [item.sets, item.reps]), [[3, reps]]);
  });
}

test('starts a fresh draft when asked for a different named plan', () => {
  const initial = turn('Build a 2 day plan called Strength: day one bench press 3x8');
  assert.equal(initial.kind, 'ask');
  const reply = turn('Make me a one day plan called Mobility', initial.draft);
  assert.equal(reply.kind, 'ask');
  assert.equal(reply.draft.name, 'Mobility');
  assert.match(reply.prompt, /Which exercises/);
  assert.equal(reply.draft.days.length, 0);
});

test('a comma-separated target answers the pending draft rather than logging reps', () => {
  const initial = turn('Create a one day plan with bench press');
  assert.match(initial.prompt, /How many sets and reps/);
  const text = '3 sets, 8 reps';
  assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null);
  const reply = turn(text, initial.draft);
  assert.equal(reply?.kind, 'save');
  assert.deepEqual(reply.plan.days[0].exercises.map(item => [item.sets, item.reps]), [[3, 8]]);
});

test('a past-tense multi-set report neither changes the draft nor logs a single set', () => {
  const initial = turn('Create a one day plan with bench press');
  const text = 'I did 3 sets, 8 reps';
  assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null);
  assert.equal(turn(text, initial.draft), null);
  assert.equal(turn('3 sets, 8 reps', initial.draft)?.kind, 'save');
});

test('finishing a plan for a named day fills the draft instead of logging a set', () => {
  const initial = turn('Make a one day plan called Strength');
  const text = 'I finished the plan for Monday: bench press 3 sets of 8 reps';
  const reply = turn(text, initial.draft);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.name, 'Strength');
  const [day] = reply.plan.days;
  assert.equal(day.name, 'Monday');
  assert.deepEqual(day.exercises.map(({ exercise, sets, reps }) => [exercise.name, sets, reps]), [['Barbell Bench Press - Medium Grip', 3, 8]]);
});

test('information questions never start the saved plan', () => {
  for (const text of [
    'What exercises do I have in my training split?',
    'Which day should I start in my plan',
    'How do I start my plan',
    'When should I start my plan',
    'Why start my plan',
    'Do I start my plan',
    'Does this start my plan',
  ]) assert.equal(planAction(text), null, text);
  assert.equal(planAction('Start my training split')?.kind, 'start');
});

test('polite workout requests still run when punctuated as questions', () => {
  for (const text of [
    "Could you start today's workout?",
    'Can you please begin day two?',
    'Would you start my training split?',
    'Please start my plan?',
    'Start my plan?',
  ]) assert.equal(planAction(text)?.kind, 'start', text);
  assert.equal(planAction('Could you please finish my workout?')?.kind, 'finish');
});

test('choice questions do not start a saved workout', () => {
  for (const text of [
    "Start today's workout or do it tomorrow?",
    'Could you start day one or day two?',
    'Please begin my Friday workout, or the next session?',
  ]) assert.equal(planAction(text), null, text);
});

test('conversational lead-ins preserve saved workout actions even with a draft open', () => {
  const initial = turn('Make a one day plan called Original');
  for (const leadIn of ['Okay,', 'Ok', 'Alright,', 'Right,', 'So', 'Yeah,', 'I’m ready to', "Let's", 'Ready to', 'Okay, yeah, I am ready to']) {
    const text = `${leadIn} start today's workout`;
    assert.equal(planAction(text)?.kind, 'start', text);
    assert.equal(turn(text, initial.draft), null, text);
  }
  assert.equal(planAction('Okay, please finish my workout')?.kind, 'finish');
  assert.equal(planAction("Okay, start today's workout or do the next session?"), null);
});

test('reporting a routine performed on a named day never completes an open plan', () => {
  const initial = turn('Make a one day plan called Strength');
  assert.equal(turn('I performed my routine on Monday: bench press 3 sets of 8 reps', initial.draft), null);
  assert.equal(turn('Monday: bench press 3 sets of 8 reps', initial.draft)?.kind, 'save');
});

test('a weighted multi-set report never becomes a draft exercise', () => {
  const initial = turn('Create a one day plan with bench press');
  assert.equal(turn('I did 3 sets at 60 kg for 8 reps', initial.draft), null);
  assert.equal(turn('3 sets of 8 reps', initial.draft)?.kind, 'save');
});

test('finishing a routine on a day is a report, not finishing a plan for that day', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const time of ['on Monday', 'at noon', 'yesterday', '']) {
    assert.equal(turn(`I finished my routine ${time}: bench 3x8`, initial.draft), null, time);
  }
  for (const answer of ['I finished making my routine on Monday: bench 3x8', 'I finished my routine for Monday: bench 3x8']) {
    assert.equal(turn(answer, initial.draft)?.kind, 'save', answer);
  }
});

test('finished routines for split days fill the draft, not reports on those days', () => {
  const initial = turn('Make a one day routine called Strength');
  for (const day of ['Push day', 'Pull day', 'Legs day', 'Upper body day', 'Lower body day', 'Full body day']) {
    const reply = turn(`I finished my routine for ${day}: bench 3x8`, initial.draft);
    assert.equal(reply?.kind, 'save', day);
    assert.equal(reply.plan.days[0].name, day.replace(/ day$/, ''));
    assert.equal(turn(`I finished my routine on ${day}: bench 3x8`, initial.draft), null, day);
  }
});

test('completion reports on a day leave the draft alone for every plan noun', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const noun of ['routine', 'workout plan', 'program', 'workout split', 'training split', 'PPL split', 'upper/lower split']) {
    assert.equal(turn(`I finished my ${noun} on Monday: bench 3x8`, initial.draft), null, noun);
    assert.equal(turn(`I completed my ${noun} at noon: bench 3x8`, initial.draft), null, noun);
    assert.equal(turn(`I finished my ${noun} for Monday: bench 3x8`, initial.draft)?.kind, 'save', noun);
  }
});

test('an explicit workout plan for a named day fills the draft', () => {
  const initial = turn('Make a one day plan called Strength');
  const reply = turn('I finished my workout plan for Monday: bench press 3x8', initial.draft);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.days[0].name, 'Monday');
  assert.equal(reply.plan.days[0].exercises[0].sets, 3);
  assert.equal(turn('I completed my workout plan: bench press 3x8', initial.draft)?.kind, 'save');
});

test('a named plan completion takes its name and parses the details after the colon', () => {
  const initial = turn('Make a one day plan called Original');
  for (const [object, name, detail, day] of [
    ['workout plan called', 'Strength', 'bench press 3x8', 'Day 1'],
    ['training split named', 'Monday Strength', 'Tuesday: bench press 3x8', 'Tuesday'],
  ]) {
    const reply = turn(`I finished my ${object} ${name}: ${detail}`, initial.draft);
    assert.equal(reply?.kind, 'save', object);
    assert.equal(reply.plan.name, name);
    assert.equal(reply.plan.days[0].name, day);
    assert.deepEqual(reply.plan.days[0].exercises.map(({ sets, reps }) => [sets, reps]), [[3, 8]]);
  }
});

test('time and day qualifiers are not part of a plan title', () => {
  const initial = turn('Make a one day plan called Original');
  for (const [qualifier, day] of [['today', 'Day 1'], ['for Monday', 'Monday'], ['for day one', 'Day 1']]) {
    const reply = turn(`I finished my workout plan called Strength ${qualifier}: bench press 3x8`, initial.draft);
    assert.equal(reply?.kind, 'save', qualifier);
    assert.equal(reply.plan.name, 'Strength', qualifier);
    assert.equal(reply.plan.days[0].name, day, qualifier);
    assert.equal(reply.plan.days[0].exercises[0].reps, 8);
  }
  for (const qualifier of ['yesterday', 'last week', 'this morning', 'earlier', 'two days ago', 'on Monday']) {
    assert.equal(turn(`I finished my workout plan named Strength ${qualifier}: bench press 3x8`, initial.draft), null, qualifier);
  }
});

test('a gerund can introduce the plan object in a draft answer', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const action of ['writing', 'making', 'building', 'putting together']) {
    const reply = turn(`I finished ${action} my plan: Monday bench 3x8`, initial.draft);
    assert.equal(reply?.kind, 'save', action);
    assert.equal(reply.plan.name, 'Strength');
    assert.equal(reply.plan.days[0].name, 'Monday');
    assert.equal(reply.plan.days[0].exercises[0].reps, 8);
  }
});

test('a plan reference does not turn a past workout report into a draft answer', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const text of ['I did day one of my plan with bench press 3x8', 'I did 8 reps from my plan']) {
    assert.equal(turn(text, initial.draft), null, text);
  }
  assert.equal(turn('I built my workout plan for Monday: bench press 3x8', initial.draft)?.kind, 'save');
});

test('a new routine request after a finished-workout report asks a drafting follow-up', () => {
  const text = 'I finished my workout, make me a routine for next week';
  const reply = turn(text);
  assert.equal(reply?.kind, 'ask');
  assert.match(reply.prompt, /how many/i);
  assert.equal(planAction(text), null);
});

test('only routine requests addressed to Spotr create drafts after a workout report', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const statement of ['my trainer will make a one day routine: Monday bench 3x8', 'he made a one day routine: Monday bench 3x8']) {
    assert.equal(turn(statement), null, statement);
    assert.equal(turn(statement, initial.draft), null, statement);
    const report = `I finished my workout, ${statement}`;
    assert.equal(turn(report), null, report);
    assert.equal(turn(report, initial.draft), null, report);
  }
  for (const request of ['make me a routine', 'I need a routine', 'I want a routine', 'can you make a routine', 'let’s make a routine', 'make a workout plan for me']) {
    assert.equal(turn(`I finished my workout, ${request}`)?.kind, 'ask', request);
  }
  const forMe = turn('Make a workout plan for me');
  assert.equal(turn('One day with bench press 3x8', forMe.draft)?.kind, 'save');
});

test('an indirect request for a plan is not a logged set', () => {
  const text = 'Could you help me build a plan with bench press for 8 reps per set?';
  assert.equal(turn(text)?.kind, 'ask');
  assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null);
  assert.equal(parseCommand({ text: 'How can I build a plan for bench press for 8 reps per set?' }, defaultExerciseCatalogue), null);
});

test('explicit logging requests with plan references still log, even during a draft', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const verb of ['log', 'record', 'track', 'add a set of']) {
    const text = `I want to ${verb} bench press for 8 reps from my program`;
    assert.equal(turn(text), null, text);
    assert.equal(turn(text, initial.draft), null, text);
    assert.equal(parseCommand({ text }, defaultExerciseCatalogue)?.intent.kind, 'log', text);
  }
});

test('when a logging verb acts on a plan itself, it requests a draft rather than logging', () => {
  for (const request of ['Record my workout plan', 'Log this routine', 'Could you track my training program']) {
    const text = `${request}: Monday bench 3x8`;
    const reply = turn(text);
    assert.equal(reply?.kind, 'ask', request);
    assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null, request);
    const finished = turn('One day', reply.draft);
    assert.equal(finished?.kind, 'save', request);
    assert.equal(finished.plan.days[0].name, 'Monday', request);
    assert.equal(finished.plan.days[0].exercises[0].reps, 8, request);
  }
});

test('recording plan results, history, log, or progress logs a set without replacing the draft', () => {
  const initial = turn('Make a one day plan called Strength');
  for (const noun of ['results', 'history', 'log', 'progress']) {
    const text = `Record my workout plan ${noun}: bench press for 8 reps`;
    assert.equal(turn(text), null, text);
    assert.equal(turn(text, initial.draft), null, text);
    const command = parseCommand({ text }, defaultExerciseCatalogue);
    assert.equal(command?.intent.kind, 'log', text);
    assert.equal(command.intent.metrics.reps, 8, text);
  }
});

test('for me does not make a routine description a request', () => {
  const initial = turn('Make a one day plan called Strength');
  const text = 'A routine for me usually looks like this: Monday bench 3x8';
  assert.equal(turn(text), null);
  assert.equal(turn(text, initial.draft), null);
  for (const request of ['Plan a routine for me', 'Suggest a routine for me']) {
    const reply = turn(request);
    assert.equal(reply?.kind, 'ask');
    assert.equal(turn('One day with bench press 3x8', reply.draft)?.kind, 'save');
  }
});

test('split squat is an exercise in workout commands and draft answers', () => {
  const text = 'Do my split squat with dumbbells for 8 reps';
  assert.equal(planAction(text), null);
  assert.equal(parseCommand({ text }, defaultExerciseCatalogue)?.intent.exercise?.name, 'Split Squat with Dumbbells');
  const first = turn('Make a two day plan. Day 1: bench 3x8');
  const reply = turn('Day 2 of my plan: split squat with dumbbells 3x8', first.draft);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.days[1].exercises[0].exercise.name, 'Split Squat with Dumbbells');
});

test('qualified split names request a plan rather than recording a set', () => {
  for (const noun of ['workout split', 'training split', 'PPL split', 'upper/lower split']) {
    const text = `Build me a ${noun} with bench 3x8`;
    const reply = turn(text);
    assert.equal(reply?.kind, 'ask', noun);
    assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null, noun);
    const finished = turn('One day', reply.draft);
    assert.equal(finished?.kind, 'save', noun);
    assert.equal(finished.plan.days[0].exercises[0].sets, 3, noun);
  }
});

test('plan, routine, and program work throughout the draft and saved-plan commands', () => {
  for (const noun of ['plan', 'routine', 'program']) {
    const initial = turn(`Make a one day ${noun} called Strength`);
    const result = turn(`I made the ${noun} for Monday: bench 3x8`, initial.draft);
    assert.equal(result?.kind, 'save', noun);
    assert.equal(result.plan.days[0].name, 'Monday');
    assert.equal(turn(`Cancel my ${noun}`, initial.draft)?.kind, 'cancel');
    assert.equal(planAction(`Start my ${noun}`)?.kind, 'start');
    assert.equal(turn(`I performed my ${noun} on Monday: bench 3x8`, initial.draft), null);
  }
});

test('referencing my plan when answering for a day preserves the existing draft', () => {
  const initial = turn('Build a 2 day plan called Strength: day one bench press 3x8');
  assert.match(initial.prompt, /Which exercises.*Day 2/);
  const reply = turn('I want day 2 of my plan to be squat 3x8', initial.draft);
  assert.equal(reply.kind, 'save');
  assert.equal(reply.plan.name, 'Strength');
  const squat = parseCommand({ text: 'start squat' }, defaultExerciseCatalogue).intent.exercise;
  assert.deepEqual(reply.plan.days.map(day => day.exercises),
    [[{ ...initial.draft.days[0].exercises[0].target, exercise: initial.draft.days[0].exercises[0].exercise }],
      [{ exercise: squat, sets: 3, reps: 8 }]]);
});

test('a day answer with exercise targets takes priority over starting the workout', () => {
  const initial = turn('Build a 2 day plan called Strength: day one bench press 3x8');
  assert.match(initial.prompt, /Which exercises.*Day 2/);
  const text = "Let's do day two with squat 3x8";
  const reply = turn(text, initial.draft);
  assert.equal(reply?.kind, 'save');
  assert.equal(reply.plan.days[1].exercises[0].reps, 8);
  assert.equal(turn("Let's do day two", initial.draft), null);
  assert.equal(planAction("Let's do day two").index, 1);
});

test('recognizes a polite finish request with a punctuation separator', () => {
  assert.deepEqual(planAction('Finish my workout, please'), { kind: 'finish' });
});
