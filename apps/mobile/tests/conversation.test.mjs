import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConversation, isPromptEcho, isUnexpectedPromptEcho } from '../src/voice/conversation.ts';

test('prompt echo matches both spoken and transcribed number formats', () => {
  assert.equal(isPromptEcho('aim for eight reps at sixty two point five kilos', 'Aim for 8 reps at 62.5 kilos.'), true);
  assert.equal(isPromptEcho('8 reps', 'Aim for eight reps.'), true);
  assert.equal(isPromptEcho('9 reps', 'Aim for eight reps.'), false);
});

test('a wake-phrase command is handled once; background talk afterwards is ignored; the wake phrase alone listens once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const changes = [];
  const conversation = createConversation(active => changes.push(active));
  const say = text => conversation.final({ text }, 'hey spotr');
  assert.equal(say('log 6 reps'), null);
  assert.equal(say('Hey sporter, log 6 reps')?.text, 'log 6 reps');
  assert.equal(conversation.isActive(), false);
  assert.equal(say('same again'), null, 'no follow-up without the wake phrase or a question');
  assert.equal(say('hey spotr same again')?.text, 'same again');
  assert.deepEqual(changes, []);
  // "Hey Spotr" on its own listens for the next sentence, once.
  assert.equal(say('Hey, spotter!'), null);
  assert.equal(conversation.isActive(), true);
  assert.equal(say('bench 80 for 8')?.text, 'bench 80 for 8');
  assert.equal(say('and another'), null);
  assert.deepEqual(changes, [true, false]);
});

test('after Spotr asks a question the answer needs no wake phrase, once, within the reply window', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const changes = [];
  const conversation = createConversation(active => changes.push(active));
  const say = text => conversation.final({ text }, 'hey spotr');
  conversation.expectReply();
  assert.equal(say('eight')?.text, 'eight');
  assert.equal(say('and another'), null, 'the window closes after the answer');
  conversation.expectReply();
  t.mock.timers.tick(11_900);
  conversation.partial('ten', undefined, () => assert.fail('nothing is speaking'));
  t.mock.timers.tick(11_900);
  assert.equal(conversation.isActive(), true, 'speech keeps the window open');
  t.mock.timers.tick(100);
  assert.equal(conversation.isActive(), false);
  assert.equal(say('ten'), null);
  conversation.expectReply();
  assert.equal(say("that's all"), null, 'an end phrase is not a command');
  assert.deepEqual(changes, [true, false, true, false, true, false]);
});

test('an exact confirmation reply is not mistaken for an echo of the prompt that mentions it', () => {
  const prompt = 'Say confirm to save, or discard to cancel.';
  assert.equal(isUnexpectedPromptEcho('confirm', prompt, false), true);
  assert.equal(isUnexpectedPromptEcho('say confirm', prompt, true), true);
  assert.equal(isUnexpectedPromptEcho('confirm', prompt, true), false);
});

test("Spotr's own words are cut from the start of a sentence; the user's words stay", async () => {
  const { stripPromptEcho } = await import('../src/voice/conversation.ts');
  const prompt = 'Hey, what are we training today?';
  assert.equal(stripPromptEcho("hey what are we training today we're doing push", prompt), "we're doing push");
  assert.equal(stripPromptEcho('training today legs', prompt), 'legs');
  assert.equal(stripPromptEcho('bench 80 for 8', prompt), 'bench 80 for 8');
  assert.equal(stripPromptEcho('hey what are we training today', prompt), '');
});

test('"workout done" and friends finish the workout; ordinary sets do not', async () => {
  const { workoutDone } = await import('../src/voice/session.ts');
  for (const text of ['workout done', 'Workout is done.', "I'm done", "we're done for today", "that's it for today", 'end workout', 'okay workout finished thanks'])
    assert.equal(workoutDone(text), true, text);
  for (const text of ['done', 'bench 80 for 8', 'one more set then im done later', "I'm done with bench"])
    assert.equal(workoutDone(text), false, text);
});

test('set-count chatter is dropped before parsing', async () => {
  const { withoutSetChatter } = await import('../src/voice/session.ts');
  assert.equal(withoutSetChatter("I'm on number two now I did 85 kg of six traps"), 'I did 85 kg of six traps');
  assert.equal(withoutSetChatter('I just did my second set of bench 85 kg for six reps'), 'I just did bench 85 kg for six reps');
  assert.equal(withoutSetChatter('bench 80 for 8'), 'bench 80 for 8');
});

test('the wake word works anywhere in the sentence', async () => {
  const { afterWakeWordAnywhere } = await import('../src/voice/conversation.ts');
  const say = text => afterWakeWordAnywhere({ text })?.text ?? null;
  assert.equal(say('Spotter he spotter I did'), 'I did');
  assert.equal(say('Century Harry Potter'), '');
  assert.equal(say('I did 85 for six log that spotter'), 'I did 85 for six log that');
  assert.equal(say('okay spotter how many sets'), 'how many sets');
  assert.equal(say('I did 85 for six'), null);
});
