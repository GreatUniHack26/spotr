import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVoiceFeedback, watchClipStatus } from '../src/voice/feedback.ts';

function setup() {
  const calls = [];
  const finishes = [];
  const clipPlaybackChanges = [];
  const feedback = createVoiceFeedback({
    async duck(kind) {
      calls.push(['duck', kind]);
      return () => calls.push(['restore']);
    },
    playClip(uri, finish, playbackChanged) {
      calls.push(['play', uri]);
      finishes.push(finish);
      clipPlaybackChanges.push(playbackChanged);
      return { stop: () => calls.push(['stop', uri]) };
    },
    playSpeech(text, finish) {
      calls.push(['speak', text]);
      finishes.push(finish);
      return { stop: () => calls.push(['stop', text]) };
    },
    removeClip: uri => calls.push(['remove', uri]),
  });
  return { feedback, calls, finishes, clipPlaybackChanges };
}

test('cloud feedback ducks only after synthesis and restores the mix when playback finishes', async () => {
  const { feedback, calls, finishes } = setup();
  const { promise, resolve } = Promise.withResolvers();
  const speaking = feedback.speak('Saved.', () => promise);
  assert.deepEqual(calls, []);
  assert.equal(feedback.isPlaying(), false);
  resolve('clip.mp3');
  await speaking;
  assert.deepEqual(calls, [['duck', 'clip'], ['play', 'clip.mp3']]);
  assert.equal(feedback.isPlaying(), true);
  finishes[0]();
  await new Promise(setImmediate);
  assert.deepEqual(calls.slice(2), [['stop', 'clip.mp3'], ['remove', 'clip.mp3'], ['restore']]);
  assert.equal(feedback.isPlaying(), false);
});

test('canceling a cloud request discards its clip without ducking or playing it', async () => {
  const { feedback, calls } = setup();
  const { promise, resolve } = Promise.withResolvers();
  const speaking = feedback.speak('Saved.', () => promise);
  await feedback.stop();
  resolve('clip.mp3');
  await speaking;
  assert.deepEqual(calls, [['remove', 'clip.mp3']]);
});

test('a paused clip restores volume without discarding the clip and ducks again on resume', async () => {
  const { feedback, calls, finishes, clipPlaybackChanges } = setup();
  await feedback.speak('Saved.', async () => 'clip.mp3');
  const status = watchClipStatus(finishes[0], clipPlaybackChanges[0]);
  const paused = { playing: false, didJustFinish: false, error: null, timeControlStatus: 'paused', isBuffering: false };
  const playing = { ...paused, playing: true, timeControlStatus: 'playing' };
  status(paused);
  status(playing);
  status({ ...paused, isBuffering: true });
  await new Promise(setImmediate);
  assert.deepEqual(calls, [['duck', 'clip'], ['play', 'clip.mp3']]);
  status(paused);
  await new Promise(setImmediate);
  assert.deepEqual(calls.slice(2), [['restore']]);
  assert.equal(feedback.isPlaying(), false);
  status(playing);
  await new Promise(setImmediate);
  assert.deepEqual(calls.slice(3), [['duck', 'clip']]);
  status({ ...paused, didJustFinish: true });
  await new Promise(setImmediate);
  assert.deepEqual(calls.slice(4), [['stop', 'clip.mp3'], ['remove', 'clip.mp3'], ['restore']]);
});

test('system speech ducks after cloud failure and replacing it cannot unduck the next response', async () => {
  const { feedback, calls, finishes } = setup();
  await feedback.speak('Try again.', async () => { throw new Error('offline'); });
  await feedback.speak('Saved.');
  finishes[0]();
  await new Promise(setImmediate);
  assert.deepEqual(calls, [
    ['duck', 'speech'], ['speak', 'Try again.'], ['stop', 'Try again.'], ['restore'],
    ['duck', 'speech'], ['speak', 'Saved.'],
  ]);
  await feedback.stop();
  assert.deepEqual(calls.slice(-2), [['stop', 'Saved.'], ['restore']]);
});
