import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultExerciseCatalogue, parseCommandResult } from '@spotr/domain';
import { continuousVoiceEntry, singleCommandTranscript } from '../src/ui/voiceEntry.ts';
import { afterWakePhrase } from '../src/voice/wake.ts';

const prepare = (result, phrase, previous, catalogue = defaultExerciseCatalogue) => singleCommandTranscript(result, phrase,
  candidate => parseCommandResult(candidate, catalogue, 'kg', previous));

test('Android without continuous capture retains single-command voice even when hands-free is preferred', () => {
  assert.equal(continuousVoiceEntry(true, 'android', false), false);
  assert.equal(continuousVoiceEntry(true, 'android', true), true);
});
test('iOS and browser retain local hands-free without requiring cloud access', () => {
  assert.equal(continuousVoiceEntry(true, 'ios', false), true);
  assert.equal(continuousVoiceEntry(true, 'web', false), true);
  assert.equal(continuousVoiceEntry(false, 'ios', true), false);
});

test('single-command fallback parses a configured wake prefix and preserves bare speech', () => {
  const spoken = { text: 'hey spotr start bench press', words: [{ text: 'hey', start: 0, end: 0.1 }, { text: 'spotr', start: 0.1, end: 0.3 }, { text: 'start', start: 0.4, end: 0.6 }, { text: 'bench', start: 0.7, end: 0.8 }, { text: 'press', start: 0.8, end: 1 }] };
  assert.equal(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg'), null);
  const prepared = prepare(spoken, 'hey spotr');
  assert.equal(prepared.text, 'start bench press');
  assert.equal(prepared.words[0].text, 'start');
  assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.kind, 'start');
  const bare = { text: 'start bench press' };
  assert.equal(prepare(bare, 'hey spotr'), bare);
  assert.equal(prepare(spoken, 'hey coach'), spoken);
});
test('exercise-name wake phrases never strip a valid bare exercise command', () => {
  const bench = parseCommandResult({ text: 'start bench press' }, defaultExerciseCatalogue, 'kg').intent.exercise;
  for (const text of ['log bench press 5 reps', 'bench press 50 kg 5 reps', 'start bench press']) {
    const spoken = { text };
    const prepared = prepare(spoken, 'bench press');
    assert.equal(prepared, spoken);
    assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.exercise.id, bench.id);
  }
});
test('single-command wake prefixes must be leading and contain a following message', () => {
  const interior = { text: 'okay hey coach start bench press' };
  assert.equal(prepare(interior, 'hey coach'), interior);
  assert.equal(afterWakePhrase(interior, 'hey coach').text, 'start bench press');
  assert.equal(prepare({ text: 'Hey, coach! start bench press' }, 'hey coach').text, 'start bench press');
  const yes = { text: 'yes' };
  assert.equal(prepare(yes, 'yes'), yes);
});

test('a wake-prefixed correction is not mistaken for a valid multi-set bare command', () => {
  const prior = { reps: 8, weight: { value: 60, unit: 'kg' } };
  const spoken = { text: 'hey spotr, actually six reps' };
  assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
  const prepared = prepare(spoken, 'hey spotr', prior);
  assert.equal(prepared.text, 'actually six reps');
  assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent,
    { kind: 'correct', metrics: { reps: 6 } });
});

test('weight-bearing wake prefixes never become metrics for the spoken set', () => {
  for (const command of ['8 reps', 'squat 8 reps']) {
    const spoken = { text: `lift 20kg ${command}` };
    const bare = parseCommandResult(spoken, defaultExerciseCatalogue, 'kg');
    assert.deepEqual(bare.intent.metrics.weight, { value: 20, unit: 'kg' });
    const prepared = prepare(spoken, 'lift 20kg');
    assert.equal(prepared.text, command);
    assert.equal(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg').intent.metrics.weight, undefined);
  }
});

test('a prefixed explicit correction wins over a generic bare log without losing word confidence', () => {
  const text = 'hey spotr that was 8 reps';
  const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 99 })) };
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  assert.equal(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior).intent.kind, 'log');
  const prepared = prepare(spoken, 'hey spotr', prior);
  assert.equal(prepared.text, 'that was 8 reps');
  assert.deepEqual(prepared.words, spoken.words.slice(2));
  const parsed = parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior);
  assert.deepEqual(parsed.intent, { kind: 'correct', metrics: { reps: 8 } });
  assert.equal(parsed.confidence.reps, 99);
});

test('a wake phrase cannot remove a bare correction action or ambiguous exercise reference', () => {
  const correction = { text: 'actually six reps' };
  assert.equal(prepare(correction, 'actually', { reps: 8 }), correction);
  const catalogue = ['Alpha', 'Beta'].map(id => ({ id, name: `${id} Press`, category: 'strength', aliases: ['press'] }));
  const spoken = { text: 'press 50 kg 5 reps' };
  assert.equal(parseCommandResult(spoken, catalogue).options.length, 2);
  assert.equal(prepare(spoken, 'press', undefined, catalogue), spoken);
  const weightedPrefix = { text: 'lift 20kg press 8 reps' };
  assert.equal(parseCommandResult(weightedPrefix, catalogue).options.length, 2);
  assert.equal(prepare(weightedPrefix, 'lift 20kg', undefined, catalogue).text, 'press 8 reps');
});

test('a wake prefix must not narrow an existing exercise ambiguity', () => {
  const spoken = { text: 'squat to calf raise, eight reps' };
  assert.equal(parseCommandResult(spoken, defaultExerciseCatalogue).options.length, 2);
  assert.equal(prepare(spoken, 'squat'), spoken);
});

test('a wake prefix must not remove a qualifier confirmation even when exercise IDs match', () => {
  const spoken = { text: 'incline push-ups, eight reps' };
  const bare = parseCommandResult(spoken, defaultExerciseCatalogue);
  const stripped = parseCommandResult({ text: 'push-ups, eight reps' }, defaultExerciseCatalogue);
  assert.equal(bare.intent.exercise.id, stripped.intent.exercise.id);
  assert.equal(bare.exerciseNeedsConfirmation, true);
  assert.equal(stripped.exerciseNeedsConfirmation, undefined);
  assert.equal(prepare(spoken, 'incline'), spoken);
});

test('a wake phrase with its own set-type rejection cannot convert warm-ups into working sets or corrections', () => {
  for (const text of ['warm up squat, eight reps at 60 kilos', 'warm up actually six reps']) {
    const spoken = { text };
    assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue), { multipleSets: true });
    assert.equal(prepare(spoken, 'warm up', { reps: 8 }), spoken);
  }
});

test('named exercises keep their identity but do not inherit weights from the wake phrase', () => {
  const text = 'hey ten kilo coach bench press 8 reps';
  const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
  const bare = parseCommandResult(spoken, defaultExerciseCatalogue);
  const prepared = prepare(spoken, 'hey ten kilo coach');
  const parsed = parseCommandResult(prepared, defaultExerciseCatalogue);
  assert.equal(prepared.text, 'bench press 8 reps');
  assert.equal(parsed.intent.exercise.id, bare.intent.exercise.id);
  assert.deepEqual(bare.intent.metrics.weight, { value: 10, unit: 'kg' });
  assert.equal(parsed.intent.metrics.weight, undefined);
  assert.deepEqual(prepared.words, spoken.words.slice(4));
});

test('an explicit named set is not changed into a correction of another active exercise', () => {
  const spoken = { text: 'log bench press, that was eight reps' };
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  const bare = parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior);
  assert.equal(bare.intent.kind, 'log');
  assert.ok(bare.intent.exercise);
  assert.equal(prepare(spoken, 'log bench press', prior), spoken);
});

test('addressed assistant phrases are invocations, not exercise references in the command', () => {
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  for (const greeting of ['hey', 'hello', 'hi', 'yo', 'ok', 'okay']) {
    const wake = `${greeting} squat`;
    for (const body of ['that was eight reps', 'log bench press eight reps']) {
      const text = `${wake}, ${body}`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      const prepared = prepare(spoken, wake, prior);
      assert.equal(prepared.text, body);
      assert.deepEqual(prepared.words, spoken.words.slice(2));
      const parsed = parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior);
      assert.equal(parsed.intent.kind, body.startsWith('that') ? 'correct' : 'log');
      if (parsed.intent.kind === 'log') assert.match(parsed.intent.exercise.name, /Bench/);
    }
  }
});

test('an optional wake prefix cannot split a spoken metric into a different value', () => {
  for (const [wake, text] of [
    ['twenty', 'twenty five kilos for eight reps'],
    ['twenty', 'twenty-five kilos for eight reps'],
    ['twenty', 'twenty five reps'],
    ['one', 'one point five kilos for eight reps'],
    ['zero', 'zero point five kilos for eight reps'],
    ['zero point', 'zero point five kilos for eight reps'],
    ['zero-point', 'zero-point-five kilos for eight reps'],
    ['zero point zero', 'zero point zero five kilos for eight reps'],
    ['zero point five', 'zero point five six kilos for eight reps'],
    ['one hundred and', 'one hundred and five kilos for eight reps'],
    ['log twenty', 'log twenty-five kilos for eight reps'],
    ['record twenty', 'record twenty-five kilos for eight reps'],
  ]) {
    const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
    const bare = parseCommandResult(spoken, defaultExerciseCatalogue);
    assert.equal(bare.intent.kind, 'log');
    assert.equal(prepare(spoken, wake), spoken);
  }
});

test('an empty unknown-exercise clarification cannot become an implicit active-exercise log', () => {
  const spoken = { text: 'add a set of eight reps to moon jumps' };
  assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue), { options: [] });
  assert.equal(prepare(spoken, 'add a set'), spoken);
});

test('workout phrasing cannot split a bare numeric span at a wake boundary', () => {
  for (const lead of ['log a set of', 'record a set of', 'save a single set of', 'add 1 set of', 'add one set of', 'a set of',
    'did', 'I did', 'we have completed']) {
    const wake = `${lead} twenty`;
    for (const [body, metrics] of [
      ['five reps', { reps: 25 }],
      ['five kilos for eight reps', { reps: 8, weight: { value: 25, unit: 'kg' } }],
    ]) {
      for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
        const text = `${wake} ${body}`;
        const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
        const parsed = parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior);
        assert.ok(parsed && 'intent' in parsed, text);
        assert.deepEqual(parsed.intent.metrics, metrics, text);
        assert.equal(prepare(spoken, wake, prior), spoken);
      }
    }
  }
});

test('a complete single-set prefix cannot discard a rejected first set', () => {
  for (const lead of ['log a set of', 'record one set of', 'save a single set of', 'add 1 set of', 'a set of']) {
    const wake = `${lead} eight reps`;
    const spoken = { text: `${wake}, ten reps` };
    assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue), { multipleSets: true });
    assert.equal(prepare(spoken, wake), spoken);
  }
});

test('a compound metric prefix cannot discard a rejected first set', () => {
  for (const wake of ['eight reps at sixty kilos', 'sixty kilos for eight reps', 'eight at sixty', 'sixty for eight']) {
    for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
      const text = `${wake}, ten reps at fifty kilos`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
      assert.equal(prepare(spoken, wake, prior), spoken);
    }
  }
});

test('an incomplete unlabelled metric prefix does not block an explicit correction', () => {
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  for (const wake of ['eight for', 'eight at', 'eight with', 'log eight for', 'I did eight at']) {
    for (const separator of [', ', ' ']) {
      const text = `${wake}${separator}actually six reps`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      const prepared = prepare(spoken, wake, prior);
      assert.equal(prepared.text, 'actually six reps', text);
      assert.deepEqual(prepared.words, spoken.words.slice(wake.split(' ').length));
      const parsed = parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior);
      assert.equal(parsed.intent.kind, 'correct', text);
      assert.deepEqual(parsed.intent.metrics, { reps: 6 }, text);
    }
  }
});

test('an incomplete connector after a labelled metric still retains first-set rejection', () => {
  for (const wake of ['eight reps at', 'sixty kilos for']) {
    const continuation = wake === 'eight reps at' ? 'sixty kilos' : 'eight reps';
    const spoken = { text: `${wake} ${continuation}, ten reps at fifty kilos` };
    assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue), { multipleSets: true });
    assert.equal(prepare(spoken, wake), spoken);
  }
});

test('an incomplete compound prefix is not a plain numeric address before another set', () => {
  for (const wake of ['eight at', 'eight for', 'eight with', 'log eight for', 'I did eight at']) {
    for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
      const spoken = { text: `${wake}, sixty kilos, ten reps` };
      assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
      assert.equal(prepare(spoken, wake, prior), spoken);
    }
  }
});

test('an incomplete workout prefix yields to a new explicit logging command', () => {
  for (const wake of ['eight at', 'eight for', 'eight with', 'log eight for', 'I did eight at']) {
    for (const body of ['log ten reps', 'record sixty kilos for ten reps', 'save a single set of ten reps',
      'add 1 set of ten reps', 'log bench press ten reps', 'I did ten reps', 'we have completed ten reps',
      'a set of ten reps']) {
      for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
        for (const separator of [', ', ' ']) {
          const text = `${wake}${separator}${body}`;
          const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
          const prepared = prepare(spoken, wake, prior);
          assert.equal(prepared.text, body, text);
          assert.deepEqual(prepared.words, spoken.words.slice(wake.split(' ').length));
          const expected = parseCommandResult({ text: body }, defaultExerciseCatalogue, 'kg', prior);
          assert.equal(expected.intent.kind, 'log', body);
          assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent, expected.intent, text);
        }
      }
    }
  }
});

test('a metric wake phrase cannot turn a rejected multi-set into a single set', () => {
  const spoken = { text: 'eight reps, ten reps' };
  assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue), { multipleSets: true });
  for (const wake of ['eight reps', 'eight']) assert.equal(prepare(spoken, wake), spoken);
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  for (const [wake, text] of [
    ['eight reps', 'eight reps, actually six reps'],
    ['sixty kilos', 'sixty kilos, eight reps at fifty kilos'],
    ['60kg', '60kg, eight reps at fifty kilos'],
  ]) {
    const spoken = { text };
    assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
    assert.equal(prepare(spoken, wake, prior), spoken);
  }
});

test('an inert non-greeting prefix before an explicit correction still trims safely', () => {
  const prior = { reps: 8, weight: { value: 60, unit: 'kg' } };
  const spoken = { text: 'spotr, actually six reps' };
  assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
  const prepared = prepare(spoken, 'spotr', prior);
  assert.equal(prepared.text, 'actually six reps');
  assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent,
    { kind: 'correct', metrics: { reps: 6 } });
});

test('an inert numbered assistant name cannot inflate the actual spoken weight', () => {
  const body = 'five kilos for eight reps';
  for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
    for (const separator of [', ', ' ']) {
      const text = `Coach Twenty${separator}${body}`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      const prepared = prepare(spoken, 'coach twenty', prior);
      assert.equal(prepared.text, body);
      assert.deepEqual(prepared.words, spoken.words.slice(2));
      assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent,
        { kind: 'log', metrics: { reps: 8, weight: { value: 5, unit: 'kg' } } });
    }
  }
});

test('a logging word inside an inert numbered name is not a whole metric command', () => {
  const body = 'five kilos for eight reps';
  for (const wake of ['Log Buddy Twenty', 'Record Buddy Twenty', 'Save Buddy Twenty', 'Add Buddy Twenty',
    'Log a set of Buddy Twenty', 'Save a single set of Buddy Twenty', 'Log Buddy a set of Twenty',
    'Did Buddy Twenty', 'I did Buddy Twenty']) {
    for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
      const text = `${wake} ${body}`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      const prepared = prepare(spoken, wake, prior);
      assert.equal(prepared.text, body);
      assert.deepEqual(prepared.words, spoken.words.slice(wake.split(' ').length));
      assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent.metrics,
        { reps: 8, weight: { value: 5, unit: 'kg' } });
    }
  }
});

test('an inert assistant name does not prevent an anchored explicit single-set command', () => {
  const body = 'add one set of eight reps at sixty kilos';
  for (const wake of ['spotr', 'coach twenty']) {
    for (const prior of [undefined, { reps: 10, weight: { value: 60, unit: 'kg' } }]) {
      const text = `${wake}, ${body}`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      assert.deepEqual(parseCommandResult(spoken, defaultExerciseCatalogue, 'kg', prior), { multipleSets: true });
      const prepared = prepare(spoken, wake, prior);
      assert.equal(prepared.text, body);
      assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent,
        { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } });
    }
  }
});

test('a fallback rep count inside an assistant name is not a standalone set prefix', () => {
  const body = 'log bench press ten reps';
  for (const wake of ['Coach Eight Reps', 'Orion Eight Reps', 'Coach Eight Reps at Sixty Kilos']) {
    for (const separator of [', ', ' ']) {
      const text = `${wake}${separator}${body}`;
      const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
      const prepared = prepare(spoken, wake);
      assert.equal(prepared.text, body);
      assert.deepEqual(prepared.words, spoken.words.slice(wake.split(' ').length));
      const parsed = parseCommandResult(prepared, defaultExerciseCatalogue);
      assert.equal(parsed.intent.kind, 'log');
      assert.equal(parsed.intent.metrics.reps, 10);
      assert.match(parsed.intent.exercise.name, /Bench/);
    }
  }
});

test('separated numeric addresses cannot fuse into metrics or block an explicit correction', () => {
  const prior = { reps: 10, weight: { value: 60, unit: 'kg' } };
  for (const [wake, body, expected] of [
    ['one hundred and', 'five kilos for eight reps', { kind: 'log', metrics: { reps: 8, weight: { value: 5, unit: 'kg' } } }],
    ['twenty', 'five kilos for eight reps', { kind: 'log', metrics: { reps: 8, weight: { value: 5, unit: 'kg' } } }],
    ['zero', 'actually six reps', { kind: 'correct', metrics: { reps: 6 } }],
    ['zero point five', 'actually six reps', { kind: 'correct', metrics: { reps: 6 } }],
    ['zero', 'add one set of eight reps at sixty kilos', { kind: 'log', metrics: { reps: 8, weight: { value: 60, unit: 'kg' } } }],
  ]) {
    const text = `${wake}, ${body}`;
    const spoken = { text, words: text.split(' ').map(text => ({ text, confidence: 1 })) };
    const prepared = prepare(spoken, wake, prior);
    assert.equal(prepared.text, body);
    assert.deepEqual(prepared.words, spoken.words.slice(wake.split(' ').length));
    assert.deepEqual(parseCommandResult(prepared, defaultExerciseCatalogue, 'kg', prior).intent, expected);
  }
});
