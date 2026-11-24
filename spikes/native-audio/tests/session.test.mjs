import assert from 'node:assert/strict';
import test from 'node:test';

import { SessionGate, evaluateRun, newSessionId } from '../src/session.ts';

const ev = (sessionId, generation, extra = {}) => ({ sessionId, generation, nativeTime: 1000, ...extra });

test('accepts only the active session and generation', () => {
  const gate = new SessionGate();
  assert.equal(gate.accept(ev('a', 1)), false, 'nothing active yet');
  gate.begin('a', 1);
  assert.equal(gate.accept(ev('a', 1)), true);
  assert.equal(gate.accept(ev('a', 0)), false, 'older native generation');
  assert.equal(gate.accept(ev('b', 1)), false, 'other session');
  assert.equal(gate.rejected, 3);
});

test('gate opened without a generation adopts the first one and pins it', () => {
  const gate = new SessionGate();
  gate.begin('a');
  assert.equal(gate.accept(ev('a', 7)), true);
  assert.equal(gate.accept(ev('a', 7)), true);
  assert.equal(gate.accept(ev('a', 6)), false);
  assert.equal(gate.accept(ev('b', 7)), false);
});

test('late events after end are rejected and never recorded', () => {
  const gate = new SessionGate();
  gate.begin('a', 1);
  gate.end();
  assert.equal(gate.recordSpeech(ev('a', 1), 'background', 2000), false);
  assert.equal(gate.delivered.length, 0);
});

test('resume is a new session, so the paused one cannot deliver', () => {
  const gate = new SessionGate();
  gate.begin('a', 1);
  gate.end();
  gate.begin('b', 3);
  assert.equal(gate.recordSpeech(ev('a', 1), 'active', 2000), false);
  assert.equal(gate.recordSpeech(ev('b', 3), 'active', 2000), true);
});

test('background delivery counts real segments only, with delay', () => {
  const gate = new SessionGate();
  gate.begin('a', 1);
  gate.recordSpeech(ev('a', 1), 'background', 1250);
  gate.recordSpeech(ev('a', 1, { synthetic: true }), 'background', 1300);
  gate.recordSpeech(ev('a', 1), 'active', 1100);
  assert.equal(gate.backgroundDeliveries(), 1);
  assert.equal(gate.delivered[0].delayMs, 250);
});

test('session ids are unique and well formed', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newSessionId()));
  assert.equal(ids.size, 200);
  assert.match(newSessionId(() => 0.5, 255), /^ff-80000000-80000000$/);
});

test('run gate requires full duration, coverage and no long gap', () => {
  assert.equal(evaluateRun({ elapsedSeconds: 600, coverage: 1, maxGapMs: 0 }), 'incomplete');
  assert.equal(evaluateRun({ elapsedSeconds: 7200, coverage: 0.995, maxGapMs: 400 }), 'pass');
  assert.equal(evaluateRun({ elapsedSeconds: 7200, coverage: 0.97, maxGapMs: 400 }), 'fail');
  assert.equal(evaluateRun({ elapsedSeconds: 7300, coverage: 1, maxGapMs: 5000 }), 'fail');
});
