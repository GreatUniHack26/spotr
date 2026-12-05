import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { canFinishWhileListening, confirmationReply, RealtimeSessionExpiredError, shouldAutoListen, shouldRenewSession, voiceCaptureFallback, nextExerciseCue } from '../src/voice/session.ts';

test('without on-device wake listening a mic tap records, but automatic listening does not', () => {
  assert.equal(voiceCaptureFallback(false), 'push-to-talk');
  assert.equal(voiceCaptureFallback(true), 'manual-only');
});

test('hands-free never falls back to cloud wake listening (no audio leaves before "Hey Spotr")', () => {
  for (const automatic of [true, false]) assert.notEqual(voiceCaptureFallback(automatic), 'cloud-listening');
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

test('voice removal survives chat focus but not closing or leaving the voice screen', () => {
  const screen = readFileSync(new URL('../src/app/voice.tsx', import.meta.url), 'utf8');
  const controller = readFileSync(new URL('../src/workoutController.ts', import.meta.url), 'utf8');
  assert.match(screen, /onFocus=\{[^\n]*app\.switchToChat\(\)/);
  assert.match(screen, /useFocusEffect\(useCallback\(\(\) => \(\) => \{ void stop\.current\(\);/);
  assert.match(screen, /async function leave\(\) \{[^}]*await app\.endVoice\(\);/);
  assert.match(controller, /switchToChat: \(\) => endVoice\('chat'\)/);
  assert.match(controller, /async function endVoice\(mode[^\n]*= 'close'[^\n]*\)[^]*?if \(mode === 'close'\) clearRoutineRemoval\(\);/);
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

test('the next exercise is said once, after the set that finishes the current one', () => {
  const incline = { id: 'b2', exercise_name: 'Incline Dumbbell Press' };
  const log = { kind: 'log' };
  assert.equal(nextExerciseCue(log, { nextExercise: undefined }, { nextExercise: incline }), 'Next, Incline Dumbbell Press.');
  assert.equal(nextExerciseCue({ kind: 'same' }, null, { nextExercise: incline }), 'Next, Incline Dumbbell Press.');
  assert.equal(nextExerciseCue(log, { nextExercise: incline }, { nextExercise: incline }), null);
  assert.equal(nextExerciseCue({ kind: 'start' }, { nextExercise: undefined }, { nextExercise: incline }), null);
  assert.equal(nextExerciseCue(log, { nextExercise: undefined }, { nextExercise: undefined }), null);
});
