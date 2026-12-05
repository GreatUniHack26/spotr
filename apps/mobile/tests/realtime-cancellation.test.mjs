import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createVoiceFeedback } from '../src/voice/feedback.ts';

// Substitute only device/network boundaries; exercise the production startup state machine.
let acquireMic;
let acquireTicket;
const mocks = { mic: (...args) => acquireMic(...args), ticket: () => acquireTicket() };
globalThis.__spotrRealtimeTest = mocks;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/src/voice/realtime.ts')) {
      if (specifier === './mic' || specifier === './elevenlabs') return { url: `spotr-test:${specifier.slice(2)}`, shortCircuit: true };
      if (specifier.startsWith('./')) return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'spotr-test:mic') return { format: 'module', shortCircuit: true, source: 'export const microphone = { start: (...args) => globalThis.__spotrRealtimeTest.mic(...args) };' };
    if (url === 'spotr-test:elevenlabs') return { format: 'module', shortCircuit: true, source: 'export const realtimeTicket = () => globalThis.__spotrRealtimeTest.ticket();' };
    return next(url, context);
  },
});
const { startRealtime } = await import('../src/voice/realtime.ts');
const callbacks = signal => ({ continuous: true, keyterms: [], signal, onPartial() {}, onFinal() {}, onEnd() {} });

test('closing while permission acquisition is pending stops the eventual microphone before networking', async () => {
  let grant;
  let stopped = 0;
  acquireMic = () => new Promise(resolve => { grant = resolve; });
  acquireTicket = () => { throw new Error('Cancelled startup must not request a ticket.'); };
  const controller = new AbortController();
  const startup = startRealtime({}, callbacks(controller.signal));
  controller.abort();
  grant(() => { stopped++; });
  await assert.rejects(startup, /Voice session closed/);
  assert.equal(stopped, 1);
});

test('closing with a pending ticket stops capture immediately, without waiting for the network', async () => {
  let finishTicket;
  let stopped = 0;
  acquireMic = async () => () => { stopped++; };
  acquireTicket = () => new Promise(resolve => { finishTicket = resolve; });
  const controller = new AbortController();
  const startup = startRealtime({}, callbacks(controller.signal));
  await Promise.resolve();
  assert.equal(typeof finishTicket, 'function');
  controller.abort();
  assert.equal(stopped, 1);
  finishTicket({ token: 'test', zeroRetention: true });
  await assert.rejects(startup, /Voice session closed/);
  assert.equal(stopped, 1);
});

test('an already cancelled start never requests microphone permission', async () => {
  acquireMic = () => { throw new Error('Unexpected microphone acquisition.'); };
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(startRealtime({}, callbacks(controller.signal)), /Voice session closed/);
});

test('realtime sends silence during feedback and resumes audio without waiting for a final transcript', async t => {
  let push;
  let feedbackPlaying = true;
  const packets = [];
  acquireMic = async callback => { push = callback; return () => {}; };
  acquireTicket = async () => ({ token: 'test', zeroRetention: true });
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = originalWebSocket; });
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      queueMicrotask(() => this.onmessage({ data: JSON.stringify({ message_type: 'session_started' }) }));
    }
    send(payload) { packets.push(JSON.parse(payload)); }
    close() {}
  };
  const session = await startRealtime({}, { ...callbacks(), isFeedbackPlaying: () => feedbackPlaying });
  t.after(() => session.stop());
  const sound = new Float32Array([0.5]);
  push(sound);
  feedbackPlaying = false;
  push(sound);
  assert.equal(packets[0].audio_base_64, 'AAA=');
  assert.notEqual(packets[1].audio_base_64, 'AAA=');
});

test('realtime stops muting reply audio when a confirmation prompt ends, before feedback cleanup completes', async t => {
  let push;
  let finishPrompt;
  let restored = false;
  const cleanup = Promise.withResolvers();
  const packets = [];
  const feedback = createVoiceFeedback({
    async duck() { return () => { restored = true; }; },
    playSpeech(_text, finish) {
      finishPrompt = finish;
      return { stop: () => cleanup.promise };
    },
    playClip() { throw new Error('Unexpected clip playback'); },
    removeClip() {},
  });
  acquireMic = async callback => { push = callback; return () => {}; };
  acquireTicket = async () => ({ token: 'test', zeroRetention: true });
  const originalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = originalWebSocket; });
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      queueMicrotask(() => this.onmessage({ data: JSON.stringify({ message_type: 'session_started' }) }));
    }
    send(payload) { packets.push(JSON.parse(payload)); }
    close() {}
  };
  const session = await startRealtime({}, { ...callbacks(), isFeedbackPlaying: feedback.isPlaying });
  t.after(async () => {
    cleanup.resolve();
    await feedback.stop();
    await session.stop();
  });
  await feedback.speak('Did you mean: Start workout?');
  const samples = new Float32Array([0.5]);
  push(samples);
  assert.equal(packets[0].audio_base_64, 'AAA=');

  finishPrompt();
  await new Promise(setImmediate);
  assert.equal(restored, false);
  push(samples);
  assert.notEqual(packets[1].audio_base_64, 'AAA=');

  cleanup.resolve();
  await feedback.stop();
  assert.equal(restored, true);
});
