import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { confirmationReply, RealtimeSessionExpiredError, shouldRenewSession } from '../src/voice/session.ts';

test('voice removal survives chat focus but not closing or leaving the voice screen', () => {
  const screen = readFileSync(new URL('../src/app/voice.tsx', import.meta.url), 'utf8');
  const controller = readFileSync(new URL('../src/workoutController.ts', import.meta.url), 'utf8');
  assert.match(screen, /onFocus=\{[^\n]*app\.switchToChat\(\)/);
  assert.match(screen, /useFocusEffect\(useCallback\(\(\) => \(\) => \{ void stop\.current\(\);/);
  assert.match(screen, /async function leave\(\) \{[^}]*await app\.endVoice\(\);/);
  assert.match(controller, /switchToChat: \(\) => endVoice\('chat'\)/);
  assert.match(controller, /async function endVoice\(mode[^\n]*= 'close'\)[^]*?if \(mode === 'close'\) clearRoutineRemoval\(\);/);
});

test('muting stops capture without dropping or hiding the pending removal', () => {
  const screen = readFileSync(new URL('../src/app/voice.tsx', import.meta.url), 'utf8');
  const controller = readFileSync(new URL('../src/workoutController.ts', import.meta.url), 'utf8');
  assert.match(screen, /recording \? app\.stopVoice\(\) : app\.startVoice\(\)/);
  assert.match(controller, /if \(localContinuous\.current\) \{ await endVoice\('mute'\);/);
  assert.match(controller, /if \(mode === 'close'\) clearRoutineRemoval\(\);/);
  assert.match(controller, /setStatus\(routineRemoval\.current\?\.request\.text \?\?\s*\(mode === 'close' \?/);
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
