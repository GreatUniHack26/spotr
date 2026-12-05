import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { pcm16, silenceDetector } from '../src/voice/pcm.ts';
import { afterWakePhrase, defaultWakePhrase, normalizeWakePhrase } from '../src/voice/wake.ts';

test('encodes signed 16-bit little-endian PCM for the speech service', () => {
  assert.deepEqual(Buffer.from(pcm16(Float32Array.of(-1, 0, 1, 2)), 'base64'),
    Buffer.from([0, 128, 0, 0, 255, 127, 255, 127]));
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
