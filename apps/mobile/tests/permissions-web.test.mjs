import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const { outputText } = ts.transpileModule(readFileSync(new URL('../src/voice/permissions.web.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
function load(storage, state, capture) {
  const exports = {};
  runInNewContext(outputText, { exports, DOMException, localStorage: storage,
    navigator: { permissions: { query: async () => ({ state: state() }) }, mediaDevices: { getUserMedia: capture } },
    require: () => ({ hasLocalRecognition: async () => true }),
  });
  return exports.readVoicePermission;
}
test('unavailable survives a fresh module and inconclusive permission probe without opening capture', async () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  let state = 'prompt';
  let captures = 0;
  let read = load(storage, () => state, async () => { captures++; throw new DOMException('No microphone', 'NotFoundError'); });
  assert.equal((await read('microphone', true)).status, 'unavailable');
  read = load(storage, () => state, async () => { assert.fail('Passive queries must not record'); });
  assert.equal((await read('microphone')).status, 'unavailable');
  assert.equal(captures, 1);
  state = 'denied';
  assert.equal((await read('microphone')).status, 'denied');
  state = 'prompt';
  assert.equal((await read('microphone')).status, 'undetermined');
});
test('explicit successful retry clears unavailable and releases its acquired track', async () => {
  const values = new Map([['spotr.microphoneUnavailable.v1', 'true']]);
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  let stops = 0;
  const read = load(storage, () => 'prompt', async () => ({ getTracks: () => [{ stop() { stops++; } }] }));
  assert.equal((await read('microphone', true)).status, 'granted');
  assert.equal(stops, 1);
  assert.equal((await read('microphone')).status, 'undetermined');
});
test('disabled storage never prevents permission probes or successful track cleanup', async () => {
  const blocked = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
  const storage = { getItem: blocked, setItem: blocked, removeItem: blocked };
  let stops = 0;
  const read = load(storage, () => 'prompt', async () => ({ getTracks: () => [{ stop() { stops++; } }] }));
  assert.equal((await read('microphone')).status, 'undetermined');
  assert.equal((await read('microphone', true)).status, 'granted');
  assert.equal(stops, 1);
});
