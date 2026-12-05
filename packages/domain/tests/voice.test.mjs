import assert from 'node:assert/strict';
import test from 'node:test';
import { decide, decideTranscript, defaultExerciseCatalogue, parseCommand, parseCommandResult } from '@spotr/domain';

const bench = { id: 'bench', name: 'Barbell Bench Press', category: 'strength', aliases: ['bench press'] };
const parse = (text, scores) => parseCommand({
  text,
  words: scores && text.split(' ').map((word, index) => ({ text: word, confidence: scores[index] })),
}, [bench]);

test('repairs noisy workout terms only in speech and confirms the inferred reading', () => {
  const text = 'log sixty keylows four eight wraps';
  const speech = { text, recognition: 'on_device' };
  const parsed = parseCommand(speech, []);
  assert.deepEqual(parsed.intent.metrics, { weight: { value: 60, unit: 'kg' }, reps: 8 });
  assert.equal(decideTranscript(parsed, speech), 'confirm');
  assert.equal(parseCommand({ text }, []), null);
  for (const [utterance, reps] of [['log for reps', 4], ['log sixty kilos for for reps', 4], ['log sixty kilos for four reps', 4]]) {
    const heard = { text: utterance, confidenceSource: 'elevenlabs',
      words: utterance.split(' ').map(text => ({ text, confidence: 99 })) };
    const result = parseCommand(heard, []);
    assert.equal(result.intent.metrics.reps, reps);
    assert.equal(result.confidence.reps, 99);
    assert.equal(decideTranscript(result, heard), utterance.endsWith('four reps') ? 'beep' : 'confirm');
  }
  assert.equal(parseCommand({ ...speech, text: 'eight wraps of tape' }, []), null);
  assert.deepEqual(parseCommandResult({ ...speech, text: 'log sixty kilos four eight and nine wraps' }, []),
    { multipleSets: true });
});

test('adding a single set to an unresolved exercise never logs on the active exercise', () => {
  for (const name of ['dumbbell press', 'moon jumps']) {
    const result = parseCommandResult({ text: `Add one set of eight reps to ${name}` }, defaultExerciseCatalogue);
    assert.ok(result && (!('intent' in result) || result.intent.exercise), name);
  }
});

test('single-set effort phrases do not supply an exercise target', () => {
  for (const effort of ['failure', 'near failure', 'technical failure', 'muscular failure']) {
    const text = `Add one set of eight reps to ${effort}`;
    assert.deepEqual(parse(text)?.intent, { kind: 'log', metrics: { reps: 8 } }, text);
  }
  assert.deepEqual(parseCommandResult({ text: 'Add one set of eight reps to moon jumps to failure' }, [bench]), { options: [] });
  assert.deepEqual(parseCommandResult({ text: 'Add one set of eight reps to failure press' }, [bench]), { options: [] });
});

test('recognizes the core commands and ignores confidence on non-numeric words', () => {
  assert.deepEqual(parse('start bench press').intent, { kind: 'start', exercise: bench });
  assert.equal(parse('start workout').intent.kind, 'start');
  assert.equal(parse('undo last set').intent.kind, 'undo');
  assert.deepEqual(parse('undo last set').intent, { kind: 'undo', target: 'set' });
  assert.deepEqual(parse('undo set').intent, { kind: 'undo', target: 'set' });
  assert.deepEqual(parse('undo').intent, { kind: 'undo' });
  assert.equal(parse('same again').intent.kind, 'same');
  assert.deepEqual(parse('that was 7 reps').intent, { kind: 'correct', metrics: { reps: 7 } });
  assert.deepEqual(parse('eight reps at sixty').intent.metrics, { reps: 8, weight: { value: 60, unit: 'kg' } });
  assert.deepEqual(parse('100 kg for 8', [98, 2, 15, 94]).confidence, { reps: 94, weight: 98 });
  assert.deepEqual(parse('one hundred and twenty point five pounds for eight').intent.metrics,
    { reps: 8, weight: { value: 120.5, unit: 'lb' } });
  assert.equal(parse('100 kg for -8'), null);
  assert.equal(parse('start unknown exercise'), null);
  assert.equal(parse('I did some reps'), null);
});

test('relative clauses and equipment notes do not turn set commands into questions', () => {
  for (const text of [
    'I did 10 reps, which felt easy',
    'Log 10 reps on bench press, the machine is busy',
    'The machine is busy. Please log 10 reps on bench press.',
  ]) {
    const command = parse(text);
    assert.equal(command?.intent.kind, 'log', text);
    assert.equal(command.intent.metrics.reps, 10, text);
  }
  for (const text of ['Which exercise can I do for 10 reps', 'The machine is busy. What can I do for 10 reps', 'Is 10 reps enough?']) {
    assert.equal(parse(text), null, text);
  }
  for (const text of [
    'The chest press is busy. Log 10 reps on leg press',
    'Log 10 reps on leg press. The chest press is not available.',
  ]) {
    const words = text.split(' ').map(word => ({ text: word, confidence: word === '10' ? 96 : 99 }));
    const command = parseCommand({ text, words }, defaultExerciseCatalogue);
    assert.equal(command?.intent.exercise?.name, 'Leg Press');
    assert.equal(command.confidence.reps, 96);
  }
  const text = 'The chest press is busy. Log twenty one reps on leg press';
  const words = text.split(' ').map(word => ({ text: word, confidence: word === 'one' ? null : 96 }));
  const command = parseCommand({ text, words, recognition: 'on_device' }, defaultExerciseCatalogue);
  assert.equal(command?.partialConfidence, true);
  assert.equal(command.intent.metrics.reps, 21);
});

test('a busy right now note does not change the set exercise', () => {
  const text = 'Log 60 kg for 8 reps, the leg press is busy right now';
  assert.deepEqual(parseCommand({ text }, defaultExerciseCatalogue)?.intent,
    { kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 } });
});

test('a busy note does not discard the weight before its conjunction', () => {
  const command = parse('Log 8 reps, at 60 kg but the machine is busy right now',
    [99, 97, 99, 99, 96, 99, 99, 99, 99, 99, 99, 99, 99]);
  assert.deepEqual(command, {
    intent: { kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 } },
    confidence: { weight: 96, reps: 97 },
    weightUnitConfidence: 99,
  });
});

test('a busy note can identify equipment by weight without changing the logged weight', () => {
  for (const text of ['Log 60 kg for 8 reps, the 20 kg dumbbells are taken', 'Log 60 kg for 8 reps, but 20 kg dumbbells are taken']) {
    assert.deepEqual(parseCommandResult({ text }, [bench]), {
      intent: { kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 } },
      confidence: { weight: null, reps: null },
      weightUnitConfidence: null,
    }, text);
  }
});

test('a busy note preserves the load when the lifter says they used it', () => {
  for (const usage of ['I used', 'I was using']) {
    const text = `Log 8 reps, the 20 kg dumbbells ${usage} are taken now`;
    const scores = text.split(' ').map(word => word === '20' ? 96 : word === '8' ? 97 : 99);
    assert.deepEqual(parse(text, scores), {
      intent: { kind: 'log', metrics: { weight: { value: 20, unit: 'kg' }, reps: 8 } },
      confidence: { weight: 96, reps: 97 },
      weightUnitConfidence: 99,
    }, text);
  }
});

test('the weight of plates used is not the weight of the set', () => {
  const text = 'Log 8 reps, the 20 kg plates I used are taken now';
  assert.deepEqual(parse(text)?.intent, { kind: 'log', metrics: { reps: 8 } });
});

test('an equipment note repeating the set weight does not add another load', () => {
  for (const text of ['Log 60 kg for 8 reps, the 60 kg dumbbells are taken',
    'Log 60 kg for 8 reps, the 60 kg dumbbells I used are taken']) {
    assert.deepEqual(parse(text)?.intent,
      { kind: 'log', metrics: { weight: { value: 60, unit: 'kg' }, reps: 8 } }, text);
  }
  assert.deepEqual(parseCommandResult({ text: 'Log 60 kg for 8 reps, the 20 kg dumbbells I used are taken' }, [bench]),
    { multipleSets: true });
});

test('equipment notes do not hide a cancellation or second set', () => {
  for (const note of ['', 'the cable station is busy, ']) {
    assert.equal(parseCommandResult({ text: `Log 55 kg for 8 reps, ${note}actually cancel that` }, [bench]), null);
    assert.deepEqual(parseCommandResult({ text: `Log 55 kg for 8 reps, ${note}log 50 kg for 10 reps` }, [bench]),
      { multipleSets: true });
  }
});

test('gates threshold boundaries, unknown confidence, and implausible changes', () => {
  const scored = score => parse('100 kg for 8', [score, 99, 1, 99]);
  for (const [score, decision] of [[69, 'reask'], [70, 'reask'], [79, 'reask'], [80, 'confirm'],
    [89, 'confirm'], [90, 'check_me'], [95, 'check_me'], [96, 'beep']]) {
    assert.equal(decide(scored(score)), decision);
  }
  assert.equal(decide(parse('100 kg for 8')), 'confirm');
  assert.equal(decide(scored(99), { reps: 8, weight: { value: 60, unit: 'kg' } }), 'confirm');
  assert.equal(decide(scored(99), { reps: 2, weight: { value: 100, unit: 'kg' } }), 'confirm');
  assert.equal(decide(parse('101 kg for 8', [99, 99, 99, 99])), 'confirm');
});

test('partially scored local command words and multiword numbers cannot bypass confirmation', () => {
  const decision = (text, scores) => {
    const transcript = {
      text,
      recognition: 'on_device',
      words: text.split(' ').map((word, index) => ({ text: word, confidence: scores[index] })),
    };
    return decideTranscript(parseCommandResult(transcript, [bench]), transcript);
  };
  for (const text of ['scratch that', 'same again']) {
    assert.equal(decision(text, [99, null]), 'confirm');
    assert.equal(decision(text, [null, 65]), 'reask');
    assert.equal(decision(text, [99, 99]), 'beep');
    assert.equal(decision(text, [null, null]), 'confirm');
  }
  assert.equal(decision('log twenty one reps', [null, 99, null, null]), 'confirm');
  assert.equal(decision('log twenty one reps', [null, null, 65, null]), 'reask');
  assert.equal(decision('log twenty one reps', [null, 99, 99, null]), 'beep');
  assert.equal(decision('log twenty one reps', [null, null, null, null]), 'beep');
  assert.equal(decision('one hundred kg for eight reps', [99, null, null, null, 99, null]), 'confirm');
});

test('preserves fractional weight and its confidence, with or without a leading zero', () => {
  for (const [weight, value] of [['.5', 0.5], ['2.5', 2.5]]) {
    const result = parse(`${weight} kg for 8`, [98, 2, 15, 94]);
    assert.deepEqual(result.intent.metrics, { reps: 8, weight: { value, unit: 'kg' } });
    assert.deepEqual(result.confidence, { reps: 94, weight: 98 });
  }
  assert.equal(parse('-.5 kg for 8'), null);
  assert.equal(parse('2 kg for .5'), null);
  assert.equal(parse('two point five kg for eight').intent.metrics.weight.value, 2.5);
});

test('uses the first exact exercise name and returns options for genuinely ambiguous aliases', () => {
  const smith = { ...bench, id: 'smith', name: 'Smith Machine Bench Press' };
  const duplicate = { ...smith, id: 'duplicate' };
  const alias = { ...bench, aliases: [...bench.aliases, smith.name] };
  const catalogue = [alias, smith, duplicate];
  const exact = parseCommand({ text: 'start Smith Machine Bench Press' }, catalogue);
  assert.deepEqual(exact.intent, { kind: 'start', exercise: smith });
  const ambiguous = { text: 'start bench press' };
  assert.deepEqual(parseCommandResult(ambiguous, catalogue), { options: [alias, smith] });
  assert.equal(parseCommand(ambiguous, catalogue), null);
});

test('resolves equipment-qualified bench names with an optional medium-grip suffix', () => {
  for (const name of ['Barbell Bench Press', 'Barbell Incline Bench Press']) {
    const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === `${name} - Medium Grip`);
    assert.ok(exercise);
    for (const spokenName of [name, exercise.name]) {
      const text = `start ${spokenName}`;
      const words = text.split(' ').map(text => ({ text, confidence: 99 }));
      for (const transcript of [{ text }, { text, words }]) {
        assert.deepEqual(parseCommandResult(transcript, defaultExerciseCatalogue)?.intent, { kind: 'start', exercise });
      }
    }
    const log = parseCommandResult({ text: `eight reps at 60 kg on ${name}` }, defaultExerciseCatalogue);
    assert.equal(log?.intent.exercise, exercise);
    assert.equal(log?.exerciseNeedsConfirmation, undefined);
  }
  const text = 'start barbell bench press';
  assert.equal(parseCommandResult({ text }, defaultExerciseCatalogue)?.intent.exercise,
    parseCommandResult({ text: 'start bench press' }, defaultExerciseCatalogue)?.intent.exercise);
  assert.equal(parseCommandResult({ text }, [...defaultExerciseCatalogue, bench])?.intent.exercise, bench);
  assert.equal(parseCommandResult({ text: 'start barbell bench press with bands' }, defaultExerciseCatalogue), null);
});

test('starts an equipment-qualified exercise in either word order without guessing between matches', () => {
  const exercise = defaultExerciseCatalogue.find(exercise => exercise.name === 'Barbell Incline Bench Press - Medium Grip');
  assert.ok(exercise);
  for (const text of ['start incline barbell bench press', 'start barbell incline bench press']) {
    const words = text.split(' ').map(text => ({ text, confidence: 98 }));
    for (const transcript of [{ text }, { text, words }]) {
      assert.deepEqual(parseCommandResult(transcript, defaultExerciseCatalogue)?.intent, { kind: 'start', exercise });
    }
  }
  const transcript = { text: 'start incline barbell bench press' };
  const reordered = { ...exercise, id: 'reordered', name: 'Incline Bench Press Barbell', aliases: [] };
  assert.deepEqual(parseCommandResult(transcript, [exercise, reordered]), { options: [exercise, reordered] });
  const exact = { ...exercise, id: 'exact', name: 'Incline Barbell Bench Press', aliases: [] };
  assert.deepEqual(parseCommandResult(transcript, [exercise, reordered, exact])?.intent, { kind: 'start', exercise: exact });
  assert.equal(parseCommandResult({ text: 'start incline barbell press' }, [exercise]), null);
});

test('finds command intent and numeric confidence within natural sentences', () => {
  const metrics = { reps: 8, weight: { value: 60, unit: 'kg' } };
  for (const sentence of [
    'put me down for eight at sixty', 'I got sixty kilos for eight reps this time',
    'I did eight reps with about sixty kilograms', 'uh log sixty kilograms eight reps please',
  ]) {
    assert.deepEqual(parse(sentence).intent, { kind: 'log', metrics }, sentence);
  }
  assert.deepEqual(parse('ok that was 60 for 8 felt heavy', [1, 2, 3, 94, 4, 97, 5, 6]).confidence, { weight: 94, reps: 97 });
  assert.deepEqual(parse('ok that was 60 for 8 felt heavy').intent, { kind: 'correct', metrics });
  assert.deepEqual(parse('that was 65 kg for 7').intent,
    { kind: 'correct', metrics: { reps: 7, weight: { value: 65, unit: 'kg' } } });
  assert.deepEqual(parse('actually make that seven reps').intent, { kind: 'correct', metrics: { reps: 7 } });
  assert.deepEqual(parse('could you switch to bench press please').intent, { kind: 'start', exercise: bench });
  assert.deepEqual(parse('do the same again').intent, { kind: 'same' });
  assert.deepEqual(parse('scratch that').intent, { kind: 'undo' });
  assert.equal(parse("don't log 60 for 8"), null);
  assert.equal(parse('either 60 for 8 or 65 for 7'), null);
  assert.equal(parse('I want to do 60 next time'), null);
});

test('ignores workout metadata numbers and requires context for an unlabeled weight', () => {
  for (const text of ['log 8 reps, set 3', 'set number three, log 8 reps', 'log 8 reps at RPE 9', 'log 8 reps, 7 RPE',
    'rest for thirty seconds after 8 reps', 'log 8 reps at 60%']) {
    assert.deepEqual(parse(text)?.intent, { kind: 'log', metrics: { reps: 8 } }, text);
  }
  assert.deepEqual(parse('60 kg for 8 reps, set 3, RPE 9, rest 2 minutes',
    [98, 1, 2, 95, 3, 4, 5, 6, 7, 8, 9, 10]).confidence, { weight: 98, reps: 95 });
  for (const text of ['60 percent for eight', '60 per cent for eight', '60% for eight',
    '60 seconds for eight', 'that was 60 percent for eight', 'log 8 reps, yesterday 3']) {
    assert.equal(parse(text), null, text);
  }
});

test('an explicit weight-only log cannot borrow proposed reps from its follow-up question', () => {
  const text = 'Log 60 kg, the bench is busy, can I do 10 reps?';
  assert.deepEqual(parseCommandResult({ text }, defaultExerciseCatalogue), { multipleSets: true });
});

test('a self-correction after an explicit set is not stripped as a question', () => {
  for (const phrase of ['what I meant was', 'I meant', 'actually']) {
    assert.deepEqual(parseCommandResult({ text: `Log 8 reps, ${phrase} 10 reps` }, [bench]), { multipleSets: true }, phrase);
  }
});

test('asks for clarification instead of interpreting a batch as one set', () => {
  for (const text of ['bench 26kg 3 sets of 8 reps', 'three sets of 8 reps', 'log twenty five sets of eight reps',
    'bench 3 sets of 8', 'bench 3x8', 'bench 3×8', '8 reps for three sets', '60 kg for 8 reps for 3 sets',
    'actually 3 sets of 8 reps', '3 sets of 8 on bench at 60 kg', '8 reps after 2 sets of 5 at 40 kg',
    'after 2 sets of 5 at 40kg', '60 kg for 8 reps after doing 2 sets of 5 reps',
    '60 kg for 8 reps after 2x5', '60 kg for 8 reps after 3 sets']) {
    assert.deepEqual(parseCommandResult({ text }, defaultExerciseCatalogue), { multipleSets: true }, text);
    assert.equal(parse(text), null, text);
  }
});

test('asks for clarification when there is more than one weight or rep value', () => {
  for (const text of ['8 reps or 9 reps', 'eight or nine', '60 kg or 65 kg', '60 kg or 65', '60 kg and 65',
    'either 60 for 8 or 65 for 7',
    'actually 60 kg or 65 kg', 'actually 8 reps or 9 reps', 'correct reps to eight or nine']) {
    assert.deepEqual(parseCommandResult({ text }, defaultExerciseCatalogue), { multipleSets: true }, text);
    assert.equal(parse(text), null, text);
  }
});

test('logs a warm-up mention only when the whole utterance supplies one weight and one rep value', () => {
  const intent = { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } };
  for (const text of ['After my warm-up I did 60 kg for 8 reps', 'I did 60 kg for 8 reps after my warmup',
    '60 kg for 8 reps after I warm up', 'After warming up, I did 60 kg for 8 reps']) {
    assert.deepEqual(parse(text)?.intent, intent, text);
  }
  for (const text of ['60 kg for 8 reps after 2 sets of warmups',
    '60 kg for 8 reps after doing 2 sets of 5 reps as a warm-up',
    '60 kg for 8 reps after 2x5 to warm up', 'warm up with 3 sets then 60 kg for 8 reps',
    'bench press warmup at 40 kg, 60 kg for 8 reps',
    '8 reps after 2 warmup sets of 5 at 40 kg', '8 reps after 2 sets of 5 at 40 kg to warm up',
    'warm-up 3 sets of 8 on bench press at 60 kg; log 8 reps',
    'warmup at 40 kg and 5 reps, then log 8 reps', 'warmup 40 kg for 5 and log 8 reps',
    'actually 8 reps after 3 warm-up sets of 8 reps', 'warmup 40 kg for 5, then actually 8 reps',
    'actually 3 warm-up sets of 8 reps', 'warmup 2x5, then 3 sets of 8 at 60 kg',
    'warm-up 40 kg for 5, then 60 kg for 8', '60 kg for eight after two sets of five while warming up',
    'after my warmup I did one set of 8 at 60 kg', 'after my warmup I did one warm-up set of 8 at 60 kg',
    '8 reps after a warmup', 'warm up at 60 kg', 'warming up', 'I did 60 kg for 8 reps while warming up']) {
    assert.deepEqual(parseCommandResult({ text }, [bench]), { multipleSets: true }, text);
    assert.equal(parse(text), null, text);
  }
  assert.deepEqual(parse('After my warm-up I did 60 kg for 8 reps',
    [1, 1, 1, 1, 1, 98, 1, 1, 96, 1]).confidence, { weight: 98, reps: 96 });
});

test('does not borrow weights, reps, or exercises from a warm-up', () => {
  for (const text of ['Warm up at 40 kg, then log 8 reps', 'Warm up for 8 reps, then log 40 kg',
    'After my warm-up at 40 kg, log 8 reps', 'After my warm-up, at 40 kg, then log 8 reps',
    'After my bench press warm-up, log 60 kg for 8 reps', 'After my warm-up on bench press, log 60 kg for 8 reps',
    'Warm up on bench press, then log 60 kg for 8 reps']) {
    assert.deepEqual(parseCommandResult({ text }, [bench]), { multipleSets: true }, text);
    assert.equal(parse(text), null, text);
  }
  assert.deepEqual(parse('After my warm-up, log bench press 60 kg for 8 reps')?.intent,
    { kind: 'log', exercise: bench, metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } });
});

test('treats correction markers after a plain warm-up preface as corrections, not new sets', () => {
  for (const text of ['After my warm-up, actually 8 reps at 60 kg', 'After my warmup actually 8 reps at 60 kg',
    'After warming up, correct that to 8 reps at 60 kg']) {
    assert.deepEqual(parse(text)?.intent,
      { kind: 'correct', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } }, text);
  }
  assert.deepEqual(parse('After my warm-up, actually 8 reps at 60 kg',
    [1, 1, 1, 1, 96, 1, 1, 98, 1]).confidence, { weight: 98, reps: 96 });
});

test('clarifies a mid-utterance actually outside a plain warm-up preface', () => {
  for (const text of ['Log bench press, actually 8 reps at 60 kg', 'For bench press, actually 8 reps at 60 kg',
    'Log bench press actually 8 reps at 60 kg', 'Log, actually 8 reps at 60 kg', 'I did 60 kg for 8 reps actually',
    'After my bench press warm-up, actually 8 reps at 60 kg', 'After my warm-up at 40 kg, actually 8 reps at 60 kg',
    'After my warm-up, log bench press, actually 8 reps at 60 kg']) {
    assert.deepEqual(parseCommandResult({ text }, [bench]), { multipleSets: true }, text);
    assert.equal(parse(text), null, text);
  }
});

test('allows plain fillers before a correction marker without allowing a log preface', () => {
  const intent = { kind: 'correct', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } };
  for (const text of ['No, actually 8 reps at 60 kg', 'No actually 8 reps at 60 kg',
    'Sorry, actually 8 reps at 60 kg', 'Oops, actually 8 reps at 60 kg', 'Wait, actually 8 reps at 60 kg',
    'Wait, sorry, actually 8 reps at 60 kg', 'After my warm-up, no, actually 8 reps at 60 kg',
    'No, 8 reps at 60 kg']) {
    assert.deepEqual(parse(text)?.intent, intent, text);
  }
  for (const text of ['Log bench press, actually 8 reps at 60 kg', 'Sorry, log bench press, actually 8 reps at 60 kg',
    'No, wait, log bench press, actually 8 reps at 60 kg', 'No, actually 8 reps at 60 kg actually']) {
    assert.deepEqual(parseCommandResult({ text }, [bench]), { multipleSets: true }, text);
    assert.equal(parse(text), null, text);
  }
});

test('a completed-set statement logs independently of a following question', () => {
  assert.deepEqual(parse('I did 10 reps, can I rest now', [99, 99, 96, 99, 99, 99, 99, 99]),
    { intent: { kind: 'log', metrics: { reps: 10 } }, confidence: { reps: 96 } });
});

test('never writes when an utterance contains a negation or cancellation', () => {
  for (const text of ["After my warm-up, don't log 60 kg for 8 reps", 'Do not log 60 kg for 8 reps',
    'Never mind, 8x60kg', '60 kg for 8 reps, cancel', '8 reps at 60 kg, not actually',
    'cancel the correction to 60 kg for 8 reps', 'dont log 3x8']) {
    assert.equal(parseCommandResult({ text }, [bench]), null, text);
  }
});

test('interprets multiplication shorthand as reps by weight only when it carries a weight unit', () => {
  const intent = { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } };
  for (const text of ['8 × 60 kg', '8x60kg', '8 X sixty kilos', '8x60kg after my warm-up']) {
    assert.deepEqual(parse(text)?.intent, intent, text);
  }
  assert.deepEqual(parse('8 × 60 kg', [96, 1, 98, 1]).confidence, { weight: 98, reps: 96 });
  assert.deepEqual(parse('actually 8x60kg')?.intent, { ...intent, kind: 'correct' });
  for (const text of ['3x8', '3 × 8', '8x60', '8x60kg after 3x8']) {
    assert.deepEqual(parseCommandResult({ text }, [bench]), { multipleSets: true }, text);
  }
});

test('re-asks rather than converting signed quantities to positive values', () => {
  for (const text of ['minus five kg for eight', 'negative five kilograms for eight',
    'minus about five kilos for eight', 'eight reps at minus sixty', '60 kg for minus eight',
    '−5 kg for 8', '- 5 kg for 8']) {
    assert.equal(parse(text), null, text);
  }
});

test('does not save a multi-set report as one set', () => {
  for (const text of ['I did 3 sets, 8 reps of bench press', 'I did three sets of eight reps', 'three sets of 8 reps']) {
    assert.equal(parse(text), null, text);
  }
});

test('sets left or remaining are context, not a multi-set report', () => {
  for (const text of ['Log 8 reps, 2 sets left', 'Log 8 reps, two sets remaining']) {
    assert.deepEqual(parse(text)?.intent, { kind: 'log', metrics: { reps: 8 } }, text);
  }
  assert.equal(parse('two sets remaining'), null);
});

test('completing multiple sets left is not a single-set report', () => {
  for (const text of ['I finished the 2 sets left, 8 reps each', 'I completed two sets remaining, 8 reps']) {
    assert.equal(parse(text), null, text);
  }
});

test('rejects unsupported undo targets rather than dispatching a different command', () => {
  assert.deepEqual(parse('please, scratch that').intent, { kind: 'undo' });
  assert.deepEqual(parse('undo last set please').intent, { kind: 'undo', target: 'set' });
  for (const text of ['undo last workout', 'undo exercise', 'undo the last set', 'undo set 3',
    'scratch that workout', 'delete the last set', 'remove the exercise with 8 reps', 'take that back']) {
    assert.equal(parse(text), null, text);
  }
});

test('exercise-prefaced questions do not log sets without a question mark', () => {
  const text = 'For leg press, can I do 10 reps instead';
  assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null);
  assert.deepEqual(parse('I did 10 reps, which felt easy').intent.metrics, { reps: 10 });
});

test('re-asks for corrections that target a numbered set instead of correcting the latest', () => {
  for (const text of ['correct set number one to 60 kg for 8 reps', 'change set #2 to seven reps',
    'correct the first set to 60 kg', 'update the 3rd set to eight reps', 'correct to 60 kg for 8 reps on set 2']) {
    assert.equal(parse(text), null, text);
  }
  assert.deepEqual(parse('correct the last set to 60 kg for 8 reps').intent,
    { kind: 'correct', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } });
});

test('keeps explicitly labeled weights after the word set', () => {
  assert.deepEqual(parse('log a set: 60 kg for 8 reps').intent,
    { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } });
  assert.deepEqual(parse('log a set: sixty pounds for eight reps, set number three').intent,
    { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'lb' } } });
});

test('allows short filler in weight and reps connectors', () => {
  for (const text of ['eight reps at a weight of sixty', '60 for a solid 8 reps', '60 for a good 8 reps']) {
    assert.deepEqual(parse(text)?.intent, { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } }, text);
  }
  assert.deepEqual(parse('eight reps at a weight of sixty', [96, 1, 2, 3, 4, 5, 98]).confidence, { weight: 98, reps: 96 });
  assert.deepEqual(parse('log 8 reps at a weight of 60%').intent, { kind: 'log', metrics: { reps: 8 } });
  assert.equal(parse('60 percent for a solid eight'), null);
  assert.equal(parse('60 for set number 3, a solid 8 reps'), null);
});

test('infers a bare correction from the previous set but requires confirmation', () => {
  const previous = { reps: 8, weight: { value: 80, unit: 'lb' } };
  const transcript = text => ({ text, words: text.split(' ').map(text => ({ text, confidence: 99 })) });
  const correct = text => parseCommand(transcript(text), [bench], 'kg', previous);
  const weight = correct('actually make that eighty five');
  assert.deepEqual(weight.intent, { kind: 'correct', metrics: { weight: { value: 85, unit: 'lb' } } });
  assert.deepEqual(weight.confidence, { weight: 99 });
  assert.equal(decide(weight, previous), 'confirm');
  assert.equal(decide({ ...weight, confidence: { weight: 65 } }, previous), 'reask');
  const reps = correct('actually make that seven');
  assert.deepEqual(reps.intent, { kind: 'correct', metrics: { reps: 7 } });
  assert.equal(decide(reps, previous), 'confirm');
  assert.deepEqual(correct('correct to 85 reps').intent, { kind: 'correct', metrics: { reps: 85 } });
  assert.deepEqual(parse('actually make that eighty five').intent,
    { kind: 'correct', metrics: { weight: { value: 85, unit: 'kg' } } });
  assert.equal(parse('actually make that seven'), null);
  assert.equal(parseCommand(transcript('make that ten'), [bench], 'kg',
    { reps: 8, weight: { value: 10, unit: 'kg' } }), null);
});

test('named set logs resolve whole exercise names and aliases without changing numeric confidence', () => {
  const metrics = { reps: 8, weight: { value: 80, unit: 'kg' } };
  const text = 'bench press, eighty kilos, eight reps';
  const result = parse(text, [1, 2, 98, 4, 96, 6]);
  assert.deepEqual(result.intent, { kind: 'log', exercise: bench, metrics });
  assert.deepEqual(result.confidence, { weight: 98, reps: 96 });
  const smith = { ...bench, id: 'smith', name: 'Smith Machine Bench Press' };
  const numbered = { ...bench, id: 'numbered', name: '45 Degree Leg Press', aliases: [] };
  const catalogue = [bench, smith, numbered];
  assert.deepEqual(parseCommand({ text: '80 kilos for eight on the Smith Machine Bench Press' }, catalogue).intent,
    { kind: 'log', exercise: smith, metrics });
  assert.deepEqual(parseCommand({ text: '45 Degree Leg Press, eighty kilos, eight reps' }, catalogue).intent,
    { kind: 'log', exercise: numbered, metrics });
  assert.deepEqual(parseCommandResult({ text }, catalogue), { options: [bench, smith] });
});

test('a more specific exercise wins, but an unmatched qualifier requires confirmation', () => {
  const text = 'incline dumbbell bench press, 25 kg for 8';
  const transcript = { text, words: text.split(' ').map(text => ({ text, confidence: 99 })) };
  const flat = defaultExerciseCatalogue.find(exercise => exercise.name === 'Dumbbell Bench Press');
  const incline = { ...flat, id: 'incline-dumbbell', name: 'Incline Dumbbell Bench Press', aliases: [] };
  const specific = parseCommand(transcript, [flat, incline]);
  assert.equal(specific.intent.exercise.id, incline.id);
  assert.equal(decide(specific), 'beep');

  const partial = parseCommand(transcript, defaultExerciseCatalogue);
  assert.equal(partial.intent.exercise.id, flat.id);
  assert.equal(decide(partial), 'confirm');
  assert.equal(decide({ ...partial, confidence: { weight: 65, reps: 99 } }), 'reask');
});

test('typed and spoken logs honor explicit grips without silently choosing medium grip', () => {
  for (const [text, expectedExercise, confirmation] of [
    ['eight reps at 60 kg on barbell incline bench press with a close grip', 'Barbell Incline Bench Press - Medium Grip', true],
    ['eight reps at 60 kg on barbell bench press with a close grip', 'Close-Grip Barbell Bench Press', false],
    ['close-grip barbell bench press, 60 kg for eight', 'Close-Grip Barbell Bench Press', false],
    ['using a wide grip, I did eight reps at 60 kg on barbell bench press', 'Wide-Grip Barbell Bench Press', false],
    ['close-grip barbell bench press, eight reps at 60 kg, with a wide grip', 'Close-Grip Barbell Bench Press', true],
    ['eight reps at 60 kg on barbell bench press, using a decline setup', 'Barbell Bench Press - Medium Grip', true],
  ]) {
    const voice = { text, recognition: 'on_device', words: text.split(' ').map(text => ({ text, confidence: 99 })) };
    for (const transcript of [{ text }, voice]) {
      const result = parseCommandResult(transcript, defaultExerciseCatalogue);
      assert.equal(result?.intent.exercise?.name, expectedExercise, text);
      assert.equal(result.exerciseNeedsConfirmation, confirmation ? true : undefined, text);
      if (transcript === voice || confirmation) {
        assert.equal(decideTranscript(result, transcript), confirmation ? 'confirm' : 'beep', text);
      }
    }
  }
});

test('an explicit rep label before the number takes precedence over weight plausibility', () => {
  const previous = { reps: 8, weight: { value: 22, unit: 'kg' } };
  for (const text of ['correct reps to 25', 'correct reps 25']) {
    const result = parseCommand({ text }, [bench], 'kg', previous);
    assert.deepEqual(result?.intent, { kind: 'correct', metrics: { reps: 25 } }, text);
  }
});

test('a bare count next to a named bodyweight exercise logs reps without weight', () => {
  const exercise = defaultExerciseCatalogue.find(entry => entry.name === 'Pullups');
  for (const text of ['pullups for eight', 'eight pullups', 'log pullups for eight']) {
    assert.deepEqual(parseCommand({ text }, defaultExerciseCatalogue)?.intent,
      { kind: 'log', exercise, metrics: { reps: 8 } }, text);
  }
  assert.equal(parseCommand({ text: 'for eight' }, defaultExerciseCatalogue), null);
});

test('bare counts do not become reps for cardio or timed exercises', () => {
  for (const text of ['run for ten', 'plank for sixty', 'dead hang for thirty']) {
    assert.equal(parseCommand({ text }, defaultExerciseCatalogue), null, text);
  }
});

test('bare counts use catalogue rep defaults rather than exercise category', () => {
  const intents = ['burpees for ten', 'jump rope for 100'].map(text =>
    parseCommand({ text }, defaultExerciseCatalogue)?.intent);
  assert.deepEqual(intents.map(intent => [intent?.exercise?.name, intent?.metrics.reps]), [
    ['Burpee', 10],
    ['Rope Jumping', 100],
  ]);
});

test('Rickshaw Deadlift accepts a bare rep count without affecting Rickshaw Carry', () => {
  const command = parseCommand({ text: 'Rickshaw Deadlift for five' }, defaultExerciseCatalogue);
  assert.equal(command?.intent.exercise?.name, 'Rickshaw Deadlift');
  assert.deepEqual(command.intent.metrics, { reps: 5 });
  assert.equal(parseCommand({ text: 'Rickshaw Carry for five' }, defaultExerciseCatalogue), null);
});
