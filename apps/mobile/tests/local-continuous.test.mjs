import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { decideTranscript, parseCommand } from '@spotr/domain';
import { createConversation } from '../src/voice/conversation.ts';

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/src/voice/local-continuous.ios.ts') || context.parentURL?.endsWith('/src/voice/local.ts')) {
      if (specifier === 'expo' || specifier === 'expo-speech-recognition') {
        return { url: `spotr-local-test:${specifier}`, shortCircuit: true };
      }
      if (specifier.startsWith('./') && !specifier.endsWith('.ts')) return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const sources = {
      'spotr-local-test:expo': 'export const requireOptionalNativeModule = () => true;',
      'spotr-local-test:expo-speech-recognition': 'export const ExpoSpeechRecognitionModule = globalThis.__localSpeechTest;',
    };
    return sources[url] ? { format: 'module', source: sources[url], shortCircuit: true } : next(url, context);
  },
});

const listeners = new Map();
const emit = (event, data) => listeners.get(event)?.(data);
const say = (transcript, isFinal = true, startTimeMillis = 0, confidence = 0.95) => emit('result', { isFinal, results: [{
  transcript, segments: transcript.split(' ').map(segment => ({ segment, startTimeMillis, confidence })),
}] });
const calls = { started: [], stopped: 0, aborted: 0 };
let sessionOptions = [];
globalThis.__localSpeechTest = {
  supportsOnDeviceRecognition: () => true, isRecognitionAvailable: () => true,
  requestPermissionsAsync: async () => ({ granted: true }),
  getMicrophonePermissionsAsync: async () => ({ granted: true }),
  getStateAsync: async () => 'inactive',
  getAudioSessionCategoryAndOptionsIOS: () => ({ categoryOptions: sessionOptions }),
  addListener(event, callback) {
    listeners.set(event, callback);
    return { remove: () => listeners.delete(event) };
  },
  start(options) { calls.started.push(options); emit('start'); },
  stop() { calls.stopped++; },
  abort() { calls.aborted++; emit('end'); },
};

const { createLocalContinuousRecognizer } = await import('../src/voice/local-continuous.ios.ts');
const { createLocalContinuousRecognizer: createUnavailable } = await import('../src/voice/local-continuous.ts');
const { localRecognizer } = await import('../src/voice/local.ts');

test('iOS push-to-talk previews interim text without returning it as a command', async () => {
  for (const isFinal of [false, true]) {
    const previews = [];
    const capture = await localRecognizer.start({ saveAudio: false, onTranscript: text => previews.push(text) });
    say('log 6 reps', isFinal, 0, 1);
    assert.deepEqual(previews, ['log 6 reps']);
    emit('end');
    const { transcript } = await capture.stop();
    assert.equal(transcript?.text ?? null, isFinal ? 'log 6 reps' : null);
  }
});

test('a placeholder segment does not mask a low local score within a spoken number', async () => {
  const capture = await localRecognizer.start({ saveAudio: false, onTranscript() {} });
  const text = 'log twenty one reps';
  emit('result', { isFinal: true, results: [{
    transcript: text,
    segments: text.split(' ').map((segment, index) => ({ segment, confidence: [1, 1, 0.65, 0][index] })),
  }] });
  emit('end');
  const { transcript } = await capture.stop();
  assert.deepEqual(transcript.words.map(word => word.confidence), [null, null, 65, null]);
  const command = parseCommand(transcript, []);
  assert.equal(command.confidence.reps, 65);
  assert.equal(decideTranscript(command, transcript), 'reask');
});

async function start(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  calls.started = [];
  calls.stopped = calls.aborted = 0;
  sessionOptions = [];
  const commands = [], shown = [];
  let ended = 0;
  const capture = await createLocalContinuousRecognizer({
    silenceMs: 900, onCommand: command => commands.push(command.text), ...options,
  }).start({ saveAudio: true, onTranscript: text => shown.push(text), onEnd: () => ended++ });
  t.after(() => capture.stop());
  return { capture, commands, shown, ended: () => ended };
}

test('only final, wake-gated commands are emitted, using the same tolerant matching as cloud', async t => {
  const { commands, shown } = await start(t);
  assert.equal(calls.started[0].requiresOnDeviceRecognition, true);
  assert.equal(calls.started[0].continuous, true);
  assert.deepEqual(calls.started[0].recordingOptions, { persist: false });
  assert.ok(calls.started[0].iosCategory.categoryOptions.includes('mixWithOthers'));
  say('bench eight');
  say('hey spotter bench', false);
  assert.deepEqual(commands, []);
  assert.deepEqual(shown, []);
  say('hey spotter bench eight');
  say('hey spotter bench eight');
  say('bench ten');
  assert.deepEqual(commands, ['bench eight']);
  assert.deepEqual(shown, commands);
});

test('iOS hands-free leaves music alone while listening, takes the AirPods mic and keeps a reply window across recognition restarts', async t => {
  const conversation = createConversation(() => {});
  const keyterms = ['hey spotr', 'bench press', 'four'];
  const { commands } = await start(t, { keyterms, conversation: {
    acceptSpeech: () => true,
    command: result => conversation.final(result, 'hey spotr'),
  } });
  assert.equal(calls.started[0].iosVoiceProcessingEnabled, false);
  assert.equal(calls.started[0].iosCategory.mode, 'default');
  assert.ok(calls.started[0].iosCategory.categoryOptions.includes('allowBluetooth'));
  assert.ok(!calls.started[0].iosCategory.categoryOptions.includes('duckOthers'));
  assert.deepEqual(calls.started[0].contextualStrings, keyterms);
  say('hey spot her log six reps');
  conversation.expectReply(); // Spotr asked a follow-up question.
  emit('end');
  t.mock.timers.tick(1);
  say('same again');
  say('stop listening');
  say('log seven reps');
  assert.deepEqual(commands, ['log six reps', 'same again']);
});

test('a configurable wake-only utterance arms only the next command and expires', async t => {
  const { commands } = await start(t, { wakePhrase: 'hey coach' });
  say('hey spotr bench eight');
  say('hey coach');
  say('squat five', true, 100);
  say('squat six', true, 200);
  say('hey coach', true, 300);
  t.mock.timers.tick(5001);
  say('squat seven', true, 400);
  assert.deepEqual(commands, ['squat five']);
});

test('iOS local confidence endpoints are unknown, while meaningful segment confidence is preserved', async t => {
  const results = [];
  await start(t, { onCommand: result => results.push(result) });
  say('hey spotr log 6 reps', true, 100, 1);
  say('hey spotr log 61 kg for 8', true, 200, 0);
  say('hey spotr log 7 reps', true, 300, 0.99);
  assert.deepEqual(results.map(result => result.words[1].confidence), [null, null, 99]);
  assert.deepEqual(results.map(result => decideTranscript(parseCommand(result, []), result)), ['beep', 'confirm', 'beep']);
});

test('a partial that is already a whole command finalizes after a short pause', async t => {
  await start(t, { conversation: {
    acceptSpeech: () => true,
    command: result => result,
    isComplete: text => /for \d+$/.test(text),
  } });
  say('hey spotr bench 80', false);
  t.mock.timers.tick(400);
  assert.equal(calls.stopped, 0);
  say('hey spotr bench 80 for 8', false);
  t.mock.timers.tick(399);
  assert.equal(calls.stopped, 0);
  t.mock.timers.tick(1);
  assert.equal(calls.stopped, 1);
});

test('listening survives iOS taking the mic (Siri closing) and only gives up on a permanent error', async t => {
  const { ended } = await start(t);
  for (let attempt = 0; attempt < 8; attempt++) {
    emit('error', { error: attempt % 2 ? 'aborted' : 'audio-capture' });
    emit('end');
    t.mock.timers.tick(3000);
  }
  assert.equal(calls.started.length, 9);
  assert.equal(ended(), 0);
  emit('start');
  emit('error', { error: 'not-allowed' });
  emit('end');
  t.mock.timers.tick(3000);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(calls.started.length, 9);
  assert.equal(ended(), 1);
});

test('silence finalizes the current utterance and end restarts without closing the session', async t => {
  const { commands, ended } = await start(t);
  say('hey spotr bench', false);
  t.mock.timers.tick(800);
  say('hey spotr bench eight', false);
  t.mock.timers.tick(899);
  assert.equal(calls.stopped, 0);
  t.mock.timers.tick(1);
  assert.equal(calls.stopped, 1);
  assert.deepEqual(commands, []);
  say('hey spotr bench eight');
  emit('end');
  t.mock.timers.tick(250);
  assert.equal(calls.started.length, 2);
  say('hey spotr bench nine');
  assert.deepEqual(commands, ['bench eight', 'bench nine']);
  assert.equal(ended(), 0);
});

test('explicit stop discards unfinished speech and cancels a pending restart', async t => {
  const { capture, commands, ended } = await start(t);
  say('hey spotr bench eight', false);
  emit('end');
  const stopped = capture.stop();
  assert.equal(capture.stop(), stopped);
  assert.deepEqual(await stopped, { transcript: null, uri: null });
  t.mock.timers.tick(1000);
  assert.equal(calls.started.length, 1);
  assert.equal(listeners.size, 0);
  assert.deepEqual(commands, []);
  assert.equal(ended(), 0);
});

test('automatic rearm preserves active speech ducking but returns to mixing after speech', async t => {
  await start(t);
  sessionOptions = ['mixWithOthers', 'duckOthers'];
  emit('end');
  t.mock.timers.tick(250);
  assert.ok(calls.started[1].iosCategory.categoryOptions.includes('duckOthers'));

  sessionOptions = ['mixWithOthers'];
  emit('end');
  t.mock.timers.tick(250);
  assert.ok(calls.started[2].iosCategory.categoryOptions.includes('mixWithOthers'));
  assert.ok(!calls.started[2].iosCategory.categoryOptions.includes('duckOthers'));
});

test('feedback with the wake phrase is ignored even when its final transcript arrives after playback', async t => {
  let playing = true;
  const { commands } = await start(t, { isFeedbackPlaying: () => playing });
  say('hey spotr confirm', false);
  playing = false;
  say('hey spotr confirm');
  assert.deepEqual(commands, []);
  say('hey spotr bench eight', true, 200);
  assert.deepEqual(commands, ['bench eight']);
});

test('an interruption disarms the pending wake phrase and stop aborts capture once', async t => {
  const { capture, commands } = await start(t);
  say('hey spotr');
  emit('error', { error: 'interrupted' });
  emit('end');
  t.mock.timers.tick(1000);
  say('bench eight');
  await capture.stop();
  await capture.stop();
  assert.equal(calls.aborted, 1);
  assert.deepEqual(commands, []);
});

test('the non-iOS implementation reports unavailable', async () => {
  const recognizer = createUnavailable({ onCommand() { assert.fail(); } });
  assert.equal(await recognizer.start({ saveAudio: false, onTranscript() {} }), null);
});

test("an utterance that starts while Spotr talks is dropped even when its final lands after", async t => {
  let talking = true;
  const { commands } = await start(t, { conversation: {
    acceptSpeech: () => !talking,
    command: result => result,
  } });
  say('hey what are we training', false);
  talking = false;
  say('hey what are we training today');
  say('push');
  assert.deepEqual(commands, ['push']);
});

test('iOS 18 segmented mode never restarts the mic between sentences and acts after a short pause', async t => {
  const { commands } = await start(t, { segmentedFinals: true, conversation: {
    acceptSpeech: () => true,
    command: result => result,
    isComplete: text => /for \d+$/.test(text),
  } });
  say('hey spotr bench 80 for 8', false);
  t.mock.timers.tick(400);
  assert.deepEqual(commands, ['hey spotr bench 80 for 8']);
  say('hey spotr bench 80 for 8');                // the recognizer's own final for the same words
  assert.deepEqual(commands, ['hey spotr bench 80 for 8'], 'not handled twice');
  say('same again', false);
  t.mock.timers.tick(900);
  say('same again');
  assert.deepEqual(commands, ['hey spotr bench 80 for 8', 'same again']);
  assert.equal(calls.stopped, 0, 'the mic is never stopped');
  assert.equal(calls.started.length, 1, 'and never restarted');
});

test('segmented mode keeps the words said after an overlap with Spotr', async t => {
  let talking = true;
  const { commands } = await start(t, { segmentedFinals: true, conversation: {
    acceptSpeech: () => !talking,
    command: result => result,
    stripEcho: text => text.replace(/^hey what are we training today\s*/i, ''),
  } });
  say('hey what are we training', false);
  talking = false;
  say("hey what are we training today we're doing push");
  assert.deepEqual(commands, ["we're doing push"]);
});
