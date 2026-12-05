import assert from 'node:assert/strict';
import test from 'node:test';
import { canReturnToVoice } from '../src/ui/voiceNavigation.ts';

test('a voice route retained underneath Settings is reused, preserving its caller and session', () => {
  assert.equal(canReturnToVoice({ routes: [{ name: 'index' }, { name: 'voice' }, { name: 'settings' }] }), true);
  assert.equal(canReturnToVoice({ routes: [{ name: '__root', state: { routes: [{ name: 'voice' }, { name: 'settings' }] } }] }), true);
  assert.equal(canReturnToVoice({ routes: [{ name: '(tabs)' }, { name: 'voice' }, { name: '(tabs)', state: { routes: [{ name: 'settings' }] } }] }), true);
});

test('opening Voice without an existing session pushes it, leaving the manual workout mounted', () => {
  assert.equal(canReturnToVoice({ routes: [{ name: 'workout' }] }), false);
  assert.equal(canReturnToVoice({ routes: [{ name: 'index' }, { name: 'settings' }] }), false);
});

test('a newer workout after the Voice settings detour is never popped to reach old Voice', () => {
  assert.equal(canReturnToVoice({ routes: [{ name: 'index' }, { name: 'voice' }, { name: 'index' }, { name: 'workout' }] }), false);
  assert.equal(canReturnToVoice({ index: 2, routes: [{ name: 'index' }, { name: 'voice' }, { name: 'workout' }] }), false);
});
