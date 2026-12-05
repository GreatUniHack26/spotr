import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// Substitute only device/network boundaries; exercise the production startup state machine.
let acquireMic;
let acquireTicket;
const mocks = { mic: () => acquireMic(), ticket: () => acquireTicket() };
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
    if (url === 'spotr-test:mic') return { format: 'module', shortCircuit: true, source: 'export const microphone = { start: () => globalThis.__spotrRealtimeTest.mic() };' };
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
