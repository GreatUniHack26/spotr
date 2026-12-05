import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, decideTranscript, parseCommand } from '@spotr/domain';
import { createLocalContinuousRecognizer } from '../src/voice/local-continuous.web.ts';
import { localRecognizer, localSpeechTranscript } from '../src/voice/local.web.ts';
import { afterWakePhrase } from '../src/voice/wake.ts';
import { createConversation } from '../src/voice/conversation.ts';

test('web hands-free asks for local recognition and only dispatches finalized wake-gated commands', async t => {
  let instance;
  class Recognition {
    static async available(options) {
      assert.deepEqual(options, { langs: ['en-US'], processLocally: true });
      return 'available';
    }
    processLocally = false;
    constructor() { instance = this; }
    start() { queueMicrotask(() => this.onstart()); }
    abort() { this.onend(); }
    emit(text, isFinal = true) {
      this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text, confidence: 0.99 }], { isFinal })] });
    }
  }
  Object.defineProperty(globalThis, 'SpeechRecognition', { value: Recognition, configurable: true });
  t.after(() => { delete globalThis.SpeechRecognition; });
  const commands = [];
  const decisions = [];
  const adapter = createLocalContinuousRecognizer({ onCommand(result) {
    commands.push(result.text);
    decisions.push(decide(parseCommand(result, [])));
  } });
  const capture = await adapter.start({ saveAudio: false, onTranscript() {} });
  assert.ok(capture);
  assert.equal(instance.processLocally, true);
  assert.equal(instance.continuous, true);
  instance.emit('log 6 reps');
  instance.emit('hey spotter log 6 reps', false);
  assert.deepEqual(commands, []);
  instance.emit('hey spotter log 6 reps');
  instance.emit('hey spotr');
  instance.emit('log 7 reps');
  instance.emit('log 8 reps');
  assert.deepEqual(commands, ['log 6 reps', 'log 7 reps']);
  assert.deepEqual(decisions, ['beep', 'beep']);
  await capture.stop();
  assert.equal(instance.onresult, null);
});

test('web hands-free does not start browser-managed cloud speech when a local model is unavailable', async t => {
  class Recognition {
    static async available() { return 'downloadable'; }
    constructor() { assert.fail('a recognizer must not start without the local model'); }
  }
  Object.defineProperty(globalThis, 'SpeechRecognition', { value: Recognition, configurable: true });
  t.after(() => { delete globalThis.SpeechRecognition; });
  const adapter = createLocalContinuousRecognizer({ onCommand() {} });
  assert.equal(await adapter.start({ saveAudio: false, onTranscript() {} }), null);
});

test('web hands-free ignores speech while Spotr talks and stays in the conversation after a command', async t => {
  let recognition;
  class Recognition {
    static async available() { return 'available'; }
    processLocally = false;
    constructor() { recognition = this; }
    start() { queueMicrotask(() => this.onstart()); }
    abort() { this.onend(); }
  }
  Object.defineProperty(globalThis, 'SpeechRecognition', { value: Recognition, configurable: true });
  t.after(() => { delete globalThis.SpeechRecognition; });
  const conversation = createConversation(() => {});
  let prompt;
  const commands = [];
  const capture = await createLocalContinuousRecognizer({
    conversation: {
      // Mirrors the controller: nothing is accepted while Spotr is speaking.
      acceptSpeech() { return !prompt; },
      command: result => conversation.final(result, 'hey spotr'),
    },
    onCommand: result => commands.push(result.text),
  }).start({ saveAudio: false, onTranscript() {} });
  assert.ok(capture);
  assert.equal(recognition.interimResults, true);
  t.after(() => { conversation.close(); return capture.stop(); });
  const say = (transcript, isFinal = true) => recognition.onresult({
    resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })],
  });
  say('hey spotter log six reps');
  assert.deepEqual(commands, ['log six reps']);
  prompt = 'How many reps?';
  conversation.expectReply();
  say('how many reps');
  say('ten');
  assert.deepEqual(commands, ['log six reps'], 'its own voice and speech over it are ignored');
  prompt = undefined;
  say('ten', false);
  assert.deepEqual(commands, ['log six reps'], 'interim results never dispatch');
  say('ten');
  say('and again');
  assert.deepEqual(commands, ['log six reps', 'ten', 'and again'], 'the conversation stays open after a command');
});

test('browser confidence placeholders use parser-only logging without bypassing ambiguity checks', () => {
  function result(text, confidence) {
    const event = Object.assign([{ transcript: 'hey spotr ' + text, confidence }], { isFinal: true });
    return afterWakePhrase(localSpeechTranscript(event), 'hey spotr');
  }
  for (const placeholder of [0, 1, undefined]) {
    const clear = result('log 6 reps', placeholder);
    const risky = result('log 61 kg for 8', placeholder);
    const undo = result('undo', placeholder);
    assert.equal(clear.words[1].confidence, null);
    assert.equal(decideTranscript(parseCommand(clear, []), clear), 'beep');
    assert.equal(decideTranscript(parseCommand(clear, []), clear, { reps: 20 }), 'confirm');
    assert.equal(decideTranscript(parseCommand(risky, []), risky), 'confirm');
    assert.equal(decideTranscript(parseCommand(undo, []), undo), 'confirm');
  }
  const low = result('log 6 reps', 0.79);
  assert.equal(decideTranscript(parseCommand(low, []), low), 'reask');
});

test('web push-to-talk previews text but returns only a fully final result', async t => {
  let instance;
  class Recognition {
    static async available() { return 'available'; }
    processLocally = false;
    constructor() { instance = this; }
    start() {}
    stop() { this.onend(); }
  }
  Object.defineProperty(globalThis, 'SpeechRecognition', { value: Recognition, configurable: true });
  t.after(() => { delete globalThis.SpeechRecognition; });
  const result = (transcript, isFinal) => Object.assign([{ transcript, confidence: 1 }], { isFinal });
  for (const [results, expected] of [
    [[result('log 6 reps', false)], null],
    [[result('log 6 reps', true), result('for 60 kilos', false)], null],
    [[result('log 6 reps', true)], 'log 6 reps'],
  ]) {
    const previews = [];
    const capture = await localRecognizer.start({ saveAudio: false, onTranscript: text => previews.push(text) });
    instance.onresult({ results });
    assert.deepEqual(previews, [results.map(entry => entry[0].transcript).join(' ')]);
    const { transcript } = await capture.stop();
    assert.equal(transcript?.text ?? null, expected);
  }
});

test('quiet browser ends never exhaust retries, but repeated audio-capture errors do', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let instance;
  let starts = 0;
  let ended = 0;
  class Recognition {
    static async available() { return 'available'; }
    processLocally = false;
    constructor() { instance = this; }
    start() { starts++; queueMicrotask(() => this.onstart()); }
    abort() { this.onend(); }
  }
  Object.defineProperty(globalThis, 'SpeechRecognition', { value: Recognition, configurable: true });
  t.after(() => { delete globalThis.SpeechRecognition; });
  const adapter = createLocalContinuousRecognizer({ onCommand() {} });
  const capture = await adapter.start({ saveAudio: false, onTranscript() {}, onEnd() { ended++; } });
  assert.ok(capture);
  for (let i = 0; i < 6; i++) {
    if (i % 2) instance.onerror({ error: 'no-speech' });
    instance.onend();
    t.mock.timers.tick(250);
    await Promise.resolve();
  }
  assert.equal(starts, 7);
  assert.equal(ended, 0);
  for (const delay of [250, 500, 1000]) {
    instance.onerror({ error: 'audio-capture' });
    instance.onend();
    t.mock.timers.tick(delay);
    await Promise.resolve();
  }
  instance.onerror({ error: 'audio-capture' });
  instance.onend();
  await Promise.resolve();
  t.mock.timers.tick(4000);
  assert.equal(starts, 10);
  assert.equal(ended, 1);
});
