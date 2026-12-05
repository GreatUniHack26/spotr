import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConversation, isPromptEcho, isUnexpectedPromptEcho } from '../src/voice/conversation.ts';

test('prompt echo matches both spoken and transcribed number formats', () => {
  assert.equal(isPromptEcho('aim for eight reps at sixty two point five kilos', 'Aim for 8 reps at 62.5 kilos.'), true);
  assert.equal(isPromptEcho('8 reps', 'Aim for eight reps.'), true);
  assert.equal(isPromptEcho('9 reps', 'Aim for eight reps.'), false);
});

test('after a command Spotr stays in the conversation for two minutes; "that\'s all" ends it', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const changes = [];
  const conversation = createConversation(active => changes.push(active));
  const say = text => conversation.final({ text }, 'hey spotr');
  assert.equal(say('log 6 reps'), null, 'no wake phrase, no conversation');
  assert.equal(say('Hey sporter, log 6 reps')?.text, 'log 6 reps');
  t.mock.timers.tick(100_000);
  assert.equal(say('same again')?.text, 'same again', 'the next set needs no wake phrase');
  t.mock.timers.tick(119_000);
  assert.equal(say('pec deck 50 for 10')?.text, 'pec deck 50 for 10', 'each command renews the two minutes');
  conversation.partial('talking', undefined, () => {});
  t.mock.timers.tick(119_999);
  assert.equal(conversation.isActive(), true, 'talking never shortens it');
  t.mock.timers.tick(1);
  assert.equal(conversation.isActive(), false);
  assert.equal(say('chatter after a long break'), null);
  assert.equal(say('Hey, spotter!'), null, 'the wake phrase alone opens it');
  assert.equal(say('bench 80 for 8')?.text, 'bench 80 for 8');
  assert.equal(say("that's all"), null);
  assert.equal(conversation.isActive(), false, 'an end phrase closes it');
  assert.deepEqual(changes, [true, false, true, false]);
});

test('after Spotr asks a question the answer needs no wake phrase', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const conversation = createConversation(() => {});
  const say = text => conversation.final({ text }, 'hey spotr');
  conversation.expectReply();
  t.mock.timers.tick(11_000);
  assert.equal(say('eight')?.text, 'eight');
  conversation.close();
  conversation.expectReply();
  t.mock.timers.tick(12_000);
  assert.equal(conversation.isActive(), false, 'an unanswered question closes after 12 s');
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

test('"Spot" at the start wakes Spotr; "spot me" mid-sentence does not', async () => {
  const { afterWakeWordAnywhere } = await import('../src/voice/conversation.ts');
  assert.equal(afterWakeWordAnywhere({ text: "Spot we're doing pool day" })?.text, "we're doing pool day");
  assert.equal(afterWakeWordAnywhere({ text: 'can you spot me on this' }), null);
});

test("Spotr's own long answer heard back, even garbled, is recognised as echo", async () => {
  const { isLikelyEcho } = await import('../src/voice/conversation.ts');
  const said = 'The lat pulldown machine is taken, so try a seated cable row or a neutral-grip pulldown on another station, around 35 kilos for 8 to 10 reps, matching your T-bar row.';
  assert.equal(isLikelyEcho('kg for 8 to 10 reps matching your tea barrow I\'m pretty sure', said), true, 'the tail of its own answer, as heard on device');
  assert.equal(isLikelyEcho('35 kilos for 8 to 10 reps matching your tea bar row', said), true);
  assert.equal(isLikelyEcho('seated cable row 50 for 10', said), false);
  assert.equal(isLikelyEcho('bench 80 for 8', 'How many reps?'), false);
});

test('"Spotter" on its own beeps and listens for 30 seconds', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let woke = 0;
  const conversation = createConversation(() => {}, () => woke++);
  assert.equal(conversation.final({ text: 'hey spotter' }, 'hey spotr'), null);
  assert.equal(woke, 1);
  t.mock.timers.tick(25_000);
  assert.equal(conversation.final({ text: 'bench 80 for 8' }, 'hey spotr')?.text, 'bench 80 for 8');
});
