import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTranscript, VoiceCheckSession } from '../src/voice/check.ts';

const phrase = 'Bench press. 60 kilos for 8.';
const result = { transcript: { text: phrase } };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));

test('voice check requires a parsed named exercise, load and reps, not a button press or arbitrary speech', () => {
  assert.equal(checkTranscript(phrase, 'kg').metrics.reps, 8);
  assert.equal(checkTranscript('Bench press. 135 pounds for 8.', 'lb').metrics.weight.unit, 'lb');
  for (const text of ['', 'hello', '60 kilos for 8', 'Bench press for 8', 'Bench press', 'undo']) assert.equal(checkTranscript(text, 'kg'), null, text);
});

test('successful check uses the real recognizer contract without saving audio or writing workout events', async () => {
  const verified = [];
  let stops = 0;
  const check = new VoiceCheckSession({ async start(options) {
    assert.equal(options.saveAudio, false);
    options.onTranscript(phrase);
    return { async stop() { stops++; return result; } };
  } }, 'kg', value => verified.push(value));
  await check.start();
  assert.equal(check.getSnapshot().phase, 'listening');
  assert.equal(check.getSnapshot().text, phrase);
  await check.stop();
  assert.equal(check.getSnapshot().phase, 'passed');
  assert.equal(verified.at(-1).metrics.weight.value, 60);
  check.dispose();
  assert.equal(stops, 1);
});

test('onEnd before start resolves still parses the final result exactly once', async () => {
  let stops = 0;
  const check = new VoiceCheckSession({ async start(options) {
    options.onEnd();
    return { async stop() { stops++; options.onEnd(); return result; } };
  } }, 'kg', () => {});
  await check.start();
  assert.equal(check.getSnapshot().phase, 'passed');
  assert.equal(stops, 1);
});

test('silence, denied capture and recognizer failures never report success', async () => {
  for (const start of [async () => null, async () => { throw new Error('denied'); }, async () => ({ async stop() { return {}; } }), async () => ({ async stop() { throw new Error('failed'); } })]) {
    let success = false;
    const check = new VoiceCheckSession({ start }, 'kg', value => { success ||= !!value; });
    await check.start();
    await check.stop();
    assert.equal(check.getSnapshot().phase, 'failed');
    assert.equal(success, false);
    check.dispose();
  }
});

test('leaving during capture startup stops the late recorder and ignores late speech', async () => {
  const startup = deferred();
  let options;
  let stops = 0;
  let success = false;
  const check = new VoiceCheckSession({ start(value) { options = value; return startup.promise; } }, 'kg', value => { success ||= !!value; });
  const starting = check.start();
  await tick();
  check.dispose();
  options.onTranscript(phrase); options.onEnd();
  startup.resolve({ async stop() { stops++; return result; } });
  await starting;
  assert.equal(stops, 1);
  assert.equal(success, false);
});

test('leaving while prior voice cleanup is pending never opens a new microphone', async () => {
  const cleanup = deferred();
  const check = new VoiceCheckSession({ async start() { assert.fail('Unexpected microphone'); } }, 'kg', () => {});
  const starting = check.start(() => cleanup.promise);
  check.dispose(); cleanup.resolve(); await starting;
});

test('leaving during final processing ignores late success and stops a live capture once', async () => {
  const processing = deferred();
  let success = false;
  let stops = 0;
  const check = new VoiceCheckSession({ async start() { return { stop() { stops++; return processing.promise; } }; } }, 'kg', value => { success ||= !!value; });
  await check.start();
  const stopping = check.stop();
  check.dispose(); processing.resolve(result); await stopping;
  assert.equal(success, false); assert.equal(stops, 1);
});
