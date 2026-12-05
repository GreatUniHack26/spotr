import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConversation, isPromptEcho, isUnexpectedPromptEcho } from '../src/voice/conversation.ts';

test('prompt echo matches both spoken and transcribed number formats', () => {
  assert.equal(isPromptEcho('aim for eight reps at sixty two point five kilos', 'Aim for 8 reps at 62.5 kilos.'), true);
  assert.equal(isPromptEcho('8 reps', 'Aim for eight reps.'), true);
  assert.equal(isPromptEcho('9 reps', 'Aim for eight reps.'), false);
});

test('a wake-phrase command is handled once; background talk afterwards is ignored', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const changes = [];
  const conversation = createConversation(active => changes.push(active));
  const say = text => conversation.final({ text }, 'hey spotr');
  assert.equal(say('log 6 reps'), null);
  assert.equal(say('Hey, spotter!'), null);
  assert.equal(say('Hey sporter, log 6 reps')?.text, 'log 6 reps');
  assert.equal(conversation.isActive(), false);
  assert.equal(say('same again'), null, 'no follow-up without the wake phrase or a question');
  assert.equal(say('hey spotr same again')?.text, 'same again');
  assert.deepEqual(changes, []);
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
