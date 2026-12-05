import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmationReply, RealtimeSessionExpiredError, shouldRenewSession } from '../src/voice/session.ts';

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
