import assert from 'node:assert/strict';
import test from 'node:test';
import { FallbackRecognizer, normalizeConfidence } from '../src/voice/recognizer.ts';
import { cloudVoiceIssue, confidenceLabel } from '../src/voice/presentation.ts';

const capture = (transcript, uri) => ({ start: async () => ({ stop: async () => ({ transcript, uri }) }) });
const options = { saveAudio: true, onTranscript() {} };
const local = { text: 'eight reps' };
const cloud = { text: 'nine reps' };

test('typed input is labeled without showing unknown STT scores; voice still shows its scores', () => {
  assert.equal(confidenceLabel('manual', { weight: null, reps: null }), ' · typed (no STT confidence)');
  assert.equal(confidenceLabel('voice', { weight: null, reps: 93.5 }), ' · weight: unknown · reps: 94%');
});

test('optional cloud voice identifies the missing configuration before recording', () => {
  const endpoint = 'https://spotr.example';
  assert.match(cloudVoiceIssue('', '', null), /No voice service URL/);
  assert.match(cloudVoiceIssue(endpoint, '', 'ready'), /Enter the tester access token/);
  assert.match(cloudVoiceIssue(endpoint, '', 'not-configured'), /server API key.*token is also required/);
  assert.match(cloudVoiceIssue(endpoint, 'tester', 'not-configured'), /server API key/);
  assert.match(cloudVoiceIssue(endpoint, 'tester', 'unavailable'), /Cannot reach/);
  assert.match(cloudVoiceIssue(endpoint, 'tester', null), /Checking/);
  assert.equal(cloudVoiceIssue(endpoint, 'tester', 'ready'), null);
});

test('retains high-confidence local results and does not send audio without opt-in', async () => {
  const deleted = [];
  const transcribe = () => assert.fail('Unexpected cloud request');
  const good = new FallbackRecognizer(capture(local, 'local.wav'), capture(null, 'recorder.wav'), transcribe,
    uri => deleted.push(uri), () => false, false);
  assert.deepEqual(await (await good.start(options)).stop(), local);
  assert.deepEqual(deleted, ['local.wav']);
  const noLocal = new FallbackRecognizer({ start: async () => null }, capture(null, 'recorder.wav'), transcribe,
    uri => deleted.push(uri), () => true, false);
  assert.equal(await noLocal.start({ ...options, saveAudio: false }), null);
});

test('routes low-confidence or unavailable recognition to Scribe once and deletes the recording', async () => {
  for (const primary of [capture(local, 'voice.wav'), { start: async () => null }]) {
    const deleted = [];
    let calls = 0;
    const fallback = new FallbackRecognizer(primary, capture(null, 'voice.wav'), async uri => {
      assert.equal(uri, 'voice.wav');
      calls++;
      return cloud;
    }, uri => deleted.push(uri), () => true, false);
    const session = await fallback.start(options);
    assert.deepEqual(await Promise.all([session.stop(), session.stop()]), [cloud, cloud]);
    assert.equal(calls, 1);
    assert.deepEqual(deleted, ['voice.wav']);
  }
  assert.equal(normalizeConfidence(0.82), 82);
  assert.equal(normalizeConfidence(-1), null);
});
