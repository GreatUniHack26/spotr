import assert from 'node:assert/strict';
import test from 'node:test';
import { decide, parseCommand, parseCommandResult } from '@spotr/domain';

const bench = { id: 'bench', name: 'Barbell Bench Press', category: 'strength', aliases: ['bench press'] };
const parse = (text, scores) => parseCommand({
  text,
  words: scores && text.split(' ').map((word, index) => ({ text: word, confidence: scores[index] })),
}, [bench]);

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

test('gates threshold boundaries, unknown confidence, and implausible changes', () => {
  const scored = score => parse('100 kg for 8', [score, 1, 1, 99]);
  for (const [score, decision] of [[69, 'reask'], [70, 'reask'], [79, 'reask'], [80, 'confirm'],
    [89, 'confirm'], [90, 'check_me'], [95, 'check_me'], [96, 'beep']]) {
    assert.equal(decide(scored(score)), decision);
  }
  assert.equal(decide(parse('100 kg for 8')), 'confirm');
  assert.equal(decide(scored(99), { reps: 8, weight: { value: 60, unit: 'kg' } }), 'confirm');
  assert.equal(decide(scored(99), { reps: 2, weight: { value: 100, unit: 'kg' } }), 'confirm');
  assert.equal(decide(parse('101 kg for 8', [99, 99, 99, 99])), 'confirm');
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
    'rest for thirty seconds after 8 reps', 'log 8 reps at 60%', 'three sets of 8 reps']) {
    assert.deepEqual(parse(text)?.intent, { kind: 'log', metrics: { reps: 8 } }, text);
  }
  assert.deepEqual(parse('60 kg for 8 reps, set 3, RPE 9, rest 2 minutes',
    [98, 1, 2, 95, 3, 4, 5, 6, 7, 8, 9, 10]).confidence, { weight: 98, reps: 95 });
  for (const text of ['60 percent for eight', '60 per cent for eight', '60% for eight',
    '60 seconds for eight', 'that was 60 percent for eight', 'log 8 reps, yesterday 3']) {
    assert.equal(parse(text), null, text);
  }
});

test('re-asks rather than converting signed quantities to positive values', () => {
  for (const text of ['minus five kg for eight', 'negative five kilograms for eight',
    'minus about five kilos for eight', 'eight reps at minus sixty', '60 kg for minus eight',
    '−5 kg for 8', '- 5 kg for 8']) {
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
