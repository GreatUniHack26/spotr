import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { decide, defaultExerciseCatalogue, parseCommand } from '@spotr/domain';
import { decideTranscript, elevenLabsTranscript } from '../src/voice/confidence.ts';
import { realtimeKeyterms } from '../src/voice/keyterms.ts';
import { pcm16, silenceDetector } from '../src/voice/pcm.ts';
import { normalizeConfidence } from '../src/voice/recognizer.ts';
import { afterWakePhrase, commandTranscript, defaultWakePhrase, normalizeWakePhrase } from '../src/voice/wake.ts';

test('encodes signed 16-bit little-endian PCM for the speech service', () => {
  assert.deepEqual(Buffer.from(pcm16(Float32Array.of(-1, 0, 1, 2)), 'base64'),
    Buffer.from([0, 128, 0, 0, 255, 127, 255, 127]));
});

test('a short filler prefix and punctuation can precede the wake phrase', () => {
  for (const filler of ['Alright', 'ok', 'so', 'um', 'uh', 'right', 'yo']) {
    const text = `${filler}, hey Spotr, start bench press`;
    const words = text.split(' ').map(word => ({ text: word, confidence: 92 }));
    assert.deepEqual(afterWakePhrase({ text, words }, defaultWakePhrase), {
      text: 'start bench press', words: words.slice(3),
    }, filler);
  }
  assert.equal(afterWakePhrase({ text: 'Um, so, hey Spotr, start bench press' }, defaultWakePhrase)?.text, 'start bench press');
  assert.equal(afterWakePhrase({ text: 'Um, so, uh, right, yo, hey Spotr, start bench press' }, defaultWakePhrase), null);
  assert.equal(afterWakePhrase({ text: 'Alright, I said hey Spotr, start bench press' }, defaultWakePhrase), null);
});

test('waits for speech then trailing silence and resets for the next utterance', () => {
  const vad = silenceDetector(500);
  const quiet = new Float32Array(1600);
  const speech = new Float32Array(1600).fill(0.1);
  for (let i = 0; i < 8; i++) assert.equal(vad.push(quiet), false);
  assert.equal(vad.push(speech), false);
  assert.equal(vad.push(speech), false);
  for (let i = 0; i < 4; i++) assert.equal(vad.push(quiet), false);
  assert.equal(vad.push(quiet), true);
  assert.equal(vad.push(quiet), false);
});

test('gates commands on the configured wake phrase and retains confidence on the command words', () => {
  const text = 'okay hey spot r, sixty kilos for eight';
  const words = text.split(' ').map(word => ({ text: word, confidence: 91 }));
  assert.deepEqual(afterWakePhrase({ text, words }, defaultWakePhrase), {
    text: 'sixty kilos for eight', words: words.slice(4),
  });
  assert.equal(afterWakePhrase({ text: 'Hey Spotter! .5 kg for 8' }, defaultWakePhrase).text, '.5 kg for 8');
  assert.equal(afterWakePhrase({ text: 'Hey Spotr.' }, defaultWakePhrase).text, '');
  assert.equal(afterWakePhrase({ text: 'just sixty kilos for eight' }, defaultWakePhrase), null);
  assert.equal(afterWakePhrase({ text: 'Hey Spotr, scratch that' }, 'hey coach'), null);
  assert.equal(afterWakePhrase({ text: 'hey coach, scratch that' }, 'HEY Coach!').text, 'scratch that');
  assert.equal(normalizeWakePhrase(''), defaultWakePhrase);
});

test('matches nearby wake-word pronunciations without accepting unrelated words', () => {
  for (const name of ['Spotter', 'Spotr', 'Spoder', 'spot r', 'Spot-R', 'Spotra']) {
    assert.equal(afterWakePhrase({ text: `Hey, ${name}! sixty kilos for eight` }, defaultWakePhrase)?.text,
      'sixty kilos for eight', name);
  }
  for (const name of ['speaker', 'spider', 'sports', 'spot', 'coach', 'spoders']) {
    assert.equal(afterWakePhrase({ text: `Hey ${name}, sixty kilos for eight` }, defaultWakePhrase), null, name);
  }
  assert.equal(afterWakePhrase({ text: 'Okay Spoder, scratch that' }, defaultWakePhrase), null);
  assert.equal(afterWakePhrase({ text: 'Okay, Skater, scratch that' }, 'okay skatr')?.text, 'scratch that');
  assert.equal(afterWakePhrase({ text: 'Hey Spoder, scratch that' }, 'hey coach'), null);
});

test('a wake phrase inside a spoken routine command is not a wake prefix', () => {
  const text = 'Remove day one in routine Strength';
  assert.equal(afterWakePhrase({ text }, 'Strength'), null);
  assert.equal(commandTranscript({ text }, 'voice', 'Strength').text, text);
  const prefixed = { text: `Strength, ${text}` };
  assert.equal(commandTranscript(prefixed, 'voice', 'Strength').text, text);
  assert.equal(commandTranscript(prefixed, 'manual', 'Strength'), prefixed);
});

test('numeric word log probabilities stay attached when the provider renders digits', () => {
  const text = 'Hey, Spoder. 60 kilos for eight.';
  const logprobs = [0, -0.2, -0.635, 0, 0, -0.416];
  const words = text.split(' ').map((word, index) => ({
    text: word, confidence: normalizeConfidence(Math.exp(logprobs[index])),
  }));
  const result = parseCommand(afterWakePhrase({ text, words }, defaultWakePhrase), []);
  assert.deepEqual(result.intent.metrics, { weight: { value: 60, unit: 'kg' }, reps: 8 });
  assert.deepEqual([Math.round(result.confidence.weight), Math.round(result.confidence.reps)], [53, 66]);
  assert.equal(decide(result), 'reask');
});

test('correct ElevenLabs numeric scores from QA commit the same sets as typed input', () => {
  for (const [text, metrics] of [
    ['I just did eight reps at 60 kilograms on barbell bench press', { weight: { value: 60, unit: 'kg' }, reps: 8 }],
    ['log eight reps', { reps: 8 }],
  ]) {
    const heard = `Hey Spotr, ${text}`;
    const words = heard.split(' ').map(word => ({
      text: word, type: 'word', logprob: word === 'eight' ? -0.88 : word === '60' ? -0.56 : -0.01,
    }));
    const transcript = afterWakePhrase(elevenLabsTranscript(heard, words), defaultWakePhrase);
    const spoken = parseCommand(transcript, defaultExerciseCatalogue);
    assert.deepEqual(spoken.intent.metrics, metrics);
    assert.deepEqual(spoken.intent, parseCommand({ text }, defaultExerciseCatalogue).intent);
    assert.equal(decide(spoken), 'reask');
    assert.equal(decideTranscript(spoken, transcript), 'check_me');
  }
});

test('uncertain, missing and implausible ElevenLabs numbers still require a user response', () => {
  const text = '60 kilograms for eight';
  for (const [logprob, previous, expected] of [
    [-1.2, undefined, 'confirm'],
    [-2, undefined, 'reask'],
    [undefined, undefined, 'confirm'],
    [-0.88, { weight: { value: 30, unit: 'kg' }, reps: 8 }, 'confirm'],
  ]) {
    const transcript = elevenLabsTranscript(text, text.split(' ').map(word => ({
      text: word, type: 'word', logprob: word === 'eight' ? logprob : -0.56,
    })));
    assert.equal(decideTranscript(parseCommand(transcript, []), transcript, previous), expected);
  }
});

test('ElevenLabs requires confirmation when an explicit weight unit is uncertain', () => {
  for (const text of ['eight reps at 60 pounds', '60 pounds for eight', 'correct to 60 pounds']) {
    for (const [logprob, expected] of [[-2, 'confirm'], [-1.2, 'confirm'], [undefined, 'confirm'], [0, 'check_me']]) {
      const transcript = elevenLabsTranscript(text, text.split(' ').map(word => ({
        text: word, type: 'word', logprob: word === 'pounds' ? logprob : word === '60' ? -0.56 : -0.88,
      })));
      const parsed = parseCommand(transcript, []);
      assert.deepEqual(parsed.intent.metrics.weight, { value: 60, unit: 'lb' });
      assert.equal(decideTranscript(parsed, transcript), expected, `${text}: ${logprob}`);
    }
  }
});

test('ElevenLabs requires confirmation when an exercise variant qualifier is uncertain', () => {
  for (const [text, qualifier, exercise] of [
    ['eight reps at 60 kg on barbell bench press with a close grip', 'close', 'Close-Grip Barbell Bench Press'],
    ['wide-grip barbell bench press, 60 kg for eight', 'wide-grip', 'Wide-Grip Barbell Bench Press'],
    ['eight reps at 60 kg on barbell incline bench press', 'incline', 'Barbell Incline Bench Press - Medium Grip'],
    ['eight reps at 20 kg on one arm pronated dumbbell triceps extension', 'pronated', 'One Arm Pronated Dumbbell Triceps Extension'],
    ['eight reps at 20 kg on one arm supinated dumbbell triceps extension', 'supinated', 'One Arm Supinated Dumbbell Triceps Extension'],
    ['eight reps on standing towel triceps extension', 'towel', 'Standing Towel Triceps Extension'],
  ]) {
    for (const [logprob, expected] of [[-2, 'confirm'], [-1.2, 'confirm'], [undefined, 'confirm'], [-0.56, 'check_me']]) {
      const transcript = elevenLabsTranscript(text, text.split(' ').map(word => ({
        text: word, type: 'word', logprob: word === qualifier ? logprob : -0.56,
      })));
      const parsed = parseCommand(transcript, defaultExerciseCatalogue);
      assert.equal(parsed.intent.exercise.name, exercise);
      assert.equal(decideTranscript(parsed, transcript), expected, `${text}: ${logprob}`);
    }
  }
});

test('on-device grip confidence follows the explicit unit policy', () => {
  const text = 'eight reps at 60 kg on barbell bench press with a close grip';
  for (const [confidence, qualifierConfidence, expected] of [
    [99, 99, 'beep'],
    [99, 92, 'check_me'],
    [99, 20, 'confirm'],
    [99, null, 'confirm'],
    [null, null, 'beep'],
  ]) {
    const transcript = { text, recognition: 'on_device', words: text.split(' ').map(word => ({
      text: word, confidence: word === 'close' ? qualifierConfidence : confidence,
    })) };
    assert.equal(decideTranscript(parseCommand(transcript, defaultExerciseCatalogue), transcript), expected);
  }
});

test('on-device confidence fallback does not apply to ElevenLabs', () => {
  const text = '60 kg for eight';
  const words = text.split(' ').map(text => ({ text, confidence: null }));
  for (const [transcript, expected] of [
    [{ text, words, recognition: 'on_device' }, 'beep'],
    [{ text, words, confidenceSource: 'elevenlabs' }, 'confirm'],
    [{ text, recognition: 'on_device', words: words.map(word => ({
      ...word, confidence: word.text === 'kg' ? null : 99,
    })) }, 'confirm'],
  ]) {
    assert.equal(decideTranscript(parseCommand(transcript, []), transcript), expected);
  }
});

test('prioritizes the configured wake word and current exercise within the provider keyterm limits', () => {
  const active = { id: 'active', name: 'Smith Machine Bench Press', aliases: [] };
  const bench = { id: 'bench', name: 'Barbell Bench Press', aliases: ['bench press', 'BENCH PRESS'] };
  const hinted = realtimeKeyterms('Hey Coach!', [bench, active], active.id);
  assert.deepEqual(hinted.slice(0, 3), ['hey coach', 'coach', 'Smith Machine Bench Press']);
  assert.deepEqual(hinted.slice(-2), ['bench press', 'Barbell Bench Press']);
  assert.ok(['reps', 'kilos', 'four', 'sixty'].every(term => hinted.includes(term)));
  const names = Array.from({ length: 120 }, (_, i) => `e${i}`);
  const terms = realtimeKeyterms('spotr', [{ ...bench, aliases: names }]);
  assert.equal(terms[0], 'spotr');
  assert.equal(terms.length, 100);
  const longTerms = realtimeKeyterms('hey coach', [{ ...bench, aliases: names.map(name => `exercise variation ${name}`) }]);
  assert.ok(longTerms.join('').length <= 1000);
  assert.ok(longTerms.length < 100);
});
