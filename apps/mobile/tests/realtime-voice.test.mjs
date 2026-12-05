import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { decide, parseCommand } from '@spotr/domain';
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
  for (const name of ['speaker', 'spider', 'sports', 'spot', 'sporter', 'coach', 'spoders']) {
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

test('prioritizes the configured wake word and current exercise within the provider keyterm limits', () => {
  const active = { id: 'active', name: 'Smith Machine Bench Press', aliases: [] };
  const bench = { id: 'bench', name: 'Barbell Bench Press', aliases: ['bench press', 'BENCH PRESS'] };
  assert.deepEqual(realtimeKeyterms('Hey Coach!', [bench, active], active.id),
    ['hey coach', 'coach', 'Smith Machine Bench Press', 'bench press', 'Barbell Bench Press']);
  const names = Array.from({ length: 120 }, (_, i) => `e${i}`);
  const terms = realtimeKeyterms('spotr', [{ ...bench, aliases: names }]);
  assert.equal(terms[0], 'spotr');
  assert.equal(terms.length, 100);
  const longTerms = realtimeKeyterms('hey coach', [{ ...bench, aliases: names.map(name => `exercise variation ${name}`) }]);
  assert.ok(longTerms.join('').length <= 1000);
  assert.ok(longTerms.length < 100);
});
