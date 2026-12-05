import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConversation, isPromptEcho } from '../src/voice/conversation.ts';

test('prompt echo matches both spoken and transcribed number formats', () => {
  assert.equal(isPromptEcho('aim for eight reps at sixty two point five kilos', 'Aim for 8 reps at 62.5 kilos.'), true);
  assert.equal(isPromptEcho('8 reps', 'Aim for eight reps.'), true);
  assert.equal(isPromptEcho('9 reps', 'Aim for eight reps.'), false);
});

test('hands-free conversation dispatches follow-ups, times out after silence, and supports explicit end', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const changes = [];
  const conversation = createConversation(active => changes.push(active));
  const say = text => conversation.final({ text }, 'hey spotr');
  assert.equal(say('log 6 reps'), null);
  assert.equal(say('Hey, spotter!'), null);
  assert.equal(say('log 6 reps')?.text, 'log 6 reps');
  t.mock.timers.tick(19_900);
  conversation.partial('yes', undefined, () => assert.fail());
  t.mock.timers.tick(19_900);
  assert.equal(conversation.isActive(), true);
  t.mock.timers.tick(100);
  assert.equal(say('yes'), null);
  assert.equal(say('Hey sporter, log 6 reps')?.text, 'log 6 reps');
  assert.equal(say("that's all"), null);
  assert.equal(say('same again'), null);
  assert.deepEqual(changes, [true, false, true, false]);
});

test('prompt fragments do not stop speech or keep a conversation alive; real replies do', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const conversation = createConversation(() => {});
  const prompt = 'Confirm: Log 6 reps?';
  let interruptions = 0;
  const partial = text => conversation.partial(text, prompt, () => interruptions++);
  conversation.final({ text: 'hey spotr' }, 'hey spotr');
  t.mock.timers.tick(19_000);
  assert.equal(partial('log 6 r'), false);
  assert.equal(isPromptEcho('CONFIRM, log 6 reps!', prompt), true);
  assert.equal(partial('!!!'), false);
  t.mock.timers.tick(1000);
  assert.equal(conversation.isActive(), false);
  conversation.final({ text: 'hey spotr' }, 'hey spotr');
  assert.equal(partial('no, that was 7'), true);
  assert.equal(interruptions, 1);
  assert.equal(conversation.final({ text: 'no, that was 7' }, 'hey spotr')?.text, 'no, that was 7');
});
