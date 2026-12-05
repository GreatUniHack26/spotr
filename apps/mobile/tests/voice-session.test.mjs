import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFinishWhileListening, confirmationReply, RealtimeSessionExpiredError, shouldAutoListen, shouldRenewSession, voiceCaptureFallback } from '../src/voice/session.ts';

test('without continuous recognition a mic tap records, but automatic listening does not', () => {
  assert.equal(voiceCaptureFallback(false, false, false), 'push-to-talk');
  assert.equal(voiceCaptureFallback(false, true, false), 'manual-only');
  assert.equal(voiceCaptureFallback(true, false, false), 'cloud-listening');
  assert.equal(voiceCaptureFallback(true, true, false), 'cloud-listening');
});

test('failed local startup cannot silently send room audio to the cloud', () => {
  assert.equal(voiceCaptureFallback(true, true, true), 'manual-only');
  assert.equal(voiceCaptureFallback(true, false, true), 'push-to-talk');
});

test('finishing allows idle or hands-free recording, not another operation or push-to-talk', () => {
  assert.equal(canFinishWhileListening('idle', false), true);
  assert.equal(canFinishWhileListening('recording', true), true);
  assert.equal(canFinishWhileListening('recording', false), false);
  assert.equal(canFinishWhileListening('starting', true), false);
  assert.equal(canFinishWhileListening('busy', true), false);
});

test('hands-free starts only for a newly active workout and honors the opt-out', () => {
  const active = { streamId: 'workout', archived: false, workout: { status: 'active' } };
  assert.equal(shouldAutoListen(true, null, active), true);
  assert.equal(shouldAutoListen(true, { ...active, workout: { status: 'completed' } }, active), true);
  assert.equal(shouldAutoListen(true, active, { ...active, streamId: 'new' }), true);
  assert.equal(shouldAutoListen(true, active, { ...active }), false);
  assert.equal(shouldAutoListen(true, null, { ...active, archived: true }), false);
  assert.equal(shouldAutoListen(false, null, active), false);
});

test('only explicit spoken answers resolve a save, never another exercise command', () => {
  assert.equal(confirmationReply('Yes, please.'), 'confirm');
  assert.equal(confirmationReply('Discard it!'), 'discard');
  assert.equal(confirmationReply('start bench press'), null);
  assert.equal(confirmationReply('did you mean confirm'), null);
  assert.equal(confirmationReply('Yes, 8'), null);
  assert.equal(confirmationReply('No, 18'), null);
});

test('renewal requires continuous mode and a normal-duration provider expiry', () => {
  const expired = new RealtimeSessionExpiredError('expired');
  assert.equal(shouldRenewSession(expired, true, 1000, 301000), true);
  assert.equal(shouldRenewSession(expired, false, 1000, 301000), false);
  assert.equal(shouldRenewSession(expired, true, 1000, 2000), false);
  assert.equal(shouldRenewSession(new Error('denied'), true, 1000, 301000), false);
  assert.equal(shouldRenewSession(undefined, true, 1000, 301000), false);
});
