import assert from 'node:assert/strict';
import test from 'node:test';
import { hasVoiceRoute } from '../src/ui/voiceNavigation.ts';

test('a voice route retained underneath Settings is reused, preserving its caller and session', () => {
  assert.equal(hasVoiceRoute({ routes: [{ name: 'index' }, { name: 'voice' }, { name: 'settings' }] }), true);
  assert.equal(hasVoiceRoute({ routes: [{ name: 'workout' }, { name: 'voice' }, { name: 'activity' }] }), true);
  assert.equal(hasVoiceRoute({ routes: [{ name: '__root', state: { routes: [{ name: 'voice' }, { name: 'settings' }] } }] }), true);
});

test('opening Voice without an existing session pushes it, leaving the manual workout mounted', () => {
  assert.equal(hasVoiceRoute({ routes: [{ name: 'workout' }] }), false);
  assert.equal(hasVoiceRoute({ routes: [{ name: 'index' }, { name: 'settings' }] }), false);
});
