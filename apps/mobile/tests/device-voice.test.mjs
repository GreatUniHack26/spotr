import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveDeviceVoiceIdentifier } from '../src/ui/deviceVoice.ts';
import { VoicePreview } from '../src/voice/preview.ts';

test('installed voice preference is revalidated and falls back after the voice is removed', async () => {
  let voices = [{ identifier: 'local-en-GB' }];
  const available = async () => voices;
  assert.equal(await resolveDeviceVoiceIdentifier('local-en-GB', available), 'local-en-GB');
  voices = [];
  assert.equal(await resolveDeviceVoiceIdentifier('local-en-GB', available), null);
  assert.equal(await resolveDeviceVoiceIdentifier(null, () => assert.fail('Default needs no lookup')), null);
  assert.equal(await resolveDeviceVoiceIdentifier('removed', async () => { throw new Error('Unavailable'); }), null);
});
test('a removed preview voice uses the default and finishes instead of remaining in Stop', async () => {
  let finished;
  const preview = new VoicePreview({ async stop() {},
    prepare: identifier => resolveDeviceVoiceIdentifier(identifier, async () => []),
    speak(identifier, done) { assert.equal(identifier, null); finished = done; },
  });
  await preview.play('removed');
  assert.equal(preview.getSnapshot().playing, 'removed');
  finished();
  assert.equal(preview.getSnapshot().playing, null);
});
test('cancelling while voice availability loads cannot start late preview speech', async () => {
  let ready;
  const preview = new VoicePreview({ async stop() {},
    prepare: identifier => resolveDeviceVoiceIdentifier(identifier, () => new Promise(resolve => { ready = resolve; })),
    speak() { assert.fail('Cancelled preview spoke'); },
  });
  const pending = preview.play('removed');
  await new Promise(resolve => setImmediate(resolve));
  preview.cancel(); ready([]); await pending;
  assert.equal(preview.getSnapshot().playing, null);
});
