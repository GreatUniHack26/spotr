import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, parseCommand } from '@spotr/domain';
import { createFeedbackEchoGuard, localWebVoice, playSavedFeedback, voiceFeedback } from '../src/voice/feedback.ts';
import { confirmationReply } from '../src/voice/session.ts';

test('auto-saved voice commands use a tone for both confidence tiers', () => {
  for (const [score, expected] of [[90, 'check_me'], [95, 'check_me'], [96, 'beep']]) {
    const decision = decide({ intent: { kind: 'log', metrics: { reps: 6 } }, confidence: { reps: score } });
    assert.equal(decision, expected);
    assert.deepEqual(voiceFeedback[decision], { kind: 'tone' });
  }
  assert.deepEqual(voiceFeedback.confirmed, { kind: 'tone' });
});

test('commands requiring confirmation or a retry still get a short spoken prompt', () => {
  const intent = { kind: 'correct', metrics: { reps: 6 } };
  assert.equal(decide({ intent, confidence: { reps: 79 } }), 'reask');
  assert.equal(decide({ intent, confidence: { reps: 89 } }), 'confirm');
  assert.equal(decide({ intent: { kind: 'undo' }, confidence: {} }), 'confirm');
  assert.equal(decide({ intent: { kind: 'same' }, confidence: {} }), 'confirm');
  assert.deepEqual(voiceFeedback.reask, { kind: 'speech', text: 'Say that again?' });
  assert.deepEqual(voiceFeedback.confirm('Correct to 6 reps'), { kind: 'speech', text: 'Confirm: Correct to 6 reps?' });
});

test('web prompts use the selected installed voice, never a remote browser voice', () => {
  const voices = [
    { voiceURI: 'english', localService: true, lang: 'en-US' },
    { voiceURI: 'selected', localService: true, lang: 'en-GB' },
    { voiceURI: 'remote', localService: false, lang: 'en-US' },
  ];
  assert.equal(localWebVoice(voices, 'selected'), voices[1]);
  assert.equal(localWebVoice(voices, null), voices[0]);
  assert.equal(localWebVoice(voices, 'remote'), voices[0]);
  assert.equal(localWebVoice([voices[2]], 'remote'), undefined);
});

test('spoken repeat, scratch and undo use the normal score tiers', () => {
  for (const text of ['same again', 'scratch that', 'undo', 'undo last set']) {
    assert.equal(decide(parseCommand({ text }, [])), 'confirm');
    for (const [confidence, expected] of [[79, 'reask'], [80, 'confirm'], [90, 'check_me'], [99, 'beep']]) {
      const words = text.split(' ').map(text => ({ text, confidence }));
      const decision = decide(parseCommand({ text, words }, []));
      assert.equal(decision, expected);
      if (decision === 'beep' || decision === 'check_me') assert.equal(voiceFeedback[decision].kind, 'tone');
    }
  }
});

test('feedback echo suppresses recognition around a tone but allows the next command', () => {
  const guard = createFeedbackEchoGuard();
  assert.equal(guard.blocksRecognition(10), false);
  guard.played(20);
  assert.equal(guard.blocksRecognition(21), true);
  assert.equal(guard.blocksRecognition(319), true);
  assert.equal(guard.blocksRecognition(320), false);
});

test('a clear typed log or a typed yes uses the save tone only after a successful local write', async () => {
  for (const text of ['60 for 8', 'log 6 reps']) {
    assert.equal(parseCommand({ text }, []).intent.kind, 'log');
  }
  assert.equal(confirmationReply('yes'), 'confirm');
  assert.equal(confirmationReply('no'), 'discard');
  assert.equal(confirmationReply('yes log 6 reps'), null);
  const timeline = [];
  const play = feedback => timeline.push(feedback.kind);
  await playSavedFeedback(async () => { timeline.push('committed'); }, play, 'confirmed');
  await assert.rejects(playSavedFeedback(async () => { throw new Error('write failed'); }, play, 'confirmed'), /write failed/);
  assert.deepEqual(timeline, ['committed', 'tone']);
});
