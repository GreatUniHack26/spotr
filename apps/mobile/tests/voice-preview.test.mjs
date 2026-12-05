import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoicePreview } from '../src/voice/preview.ts';

test('preview forwards an installed voice only after explicit play and stops on cancellation', async () => {
  const calls = [];
  let finish;
  const preview = new VoicePreview({ async stop() { calls.push('stop'); }, async prepare() { calls.push('prepare'); }, speak(identifier, done) { calls.push(identifier); finish = done; } });
  assert.deepEqual(calls, []);
  await preview.play('local-en-GB');
  assert.deepEqual(calls, ['stop', 'prepare', 'local-en-GB']);
  assert.equal(preview.getSnapshot().playing, 'local-en-GB');
  finish(); assert.equal(preview.getSnapshot().playing, null);
  await preview.play(null); assert.equal(preview.getSnapshot().playing, 'system');
  preview.cancel(); assert.equal(preview.getSnapshot().playing, null);
});

test('unused picker cleanup does not stop another speaker and late startup cannot speak', async () => {
  let ready;
  let stops = 0;
  const preview = new VoicePreview({ async stop() { stops++; }, prepare() { return new Promise(resolve => { ready = resolve; }); }, speak() { assert.fail('Cancelled preview spoke'); } });
  preview.dispose(); assert.equal(stops, 0);
  const playing = preview.play('voice');
  await new Promise(resolve => setImmediate(resolve));
  preview.dispose(); ready(); await playing;
  assert.equal(preview.getSnapshot().playing, null);
});
