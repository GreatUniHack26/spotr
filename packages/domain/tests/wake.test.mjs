import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterWakePhrase, defaultCloudVoiceId, defaultPersonaId, defaultWakePhrase, isCloudVoiceId, personas } from '../src/index.ts';

test('default wake aliases preserve the command and its confidence', () => {
  for (const alias of ['HEY Spotter!', 'hey spotr', 'hey spot her', 'hey spotted', 'a spotter', 'Hey, Sporter']) {
    const words = `${alias} log 6 reps`.split(' ').map(text => ({ text, confidence: 89 }));
    const transcript = { text: words.map(word => word.text).join(' '), words };
    assert.deepEqual(afterWakePhrase(transcript, defaultWakePhrase), { text: 'log 6 reps', words: words.slice(-3) });
    assert.equal(afterWakePhrase(transcript, 'hey coach'), null);
  }
  assert.equal(afterWakePhrase({ text: 'I need a spotter for the bench' }, defaultWakePhrase), null);
  assert.equal(afterWakePhrase({ text: 'Um, a spotter, log six reps' }, defaultWakePhrase)?.text, 'log six reps');
});

test('persona wake phrases keep their individual pronunciation tolerance and cloud voice', () => {
  const variants = { spotr: 'Spotter', coach: 'Coacch', river: 'Rivver' };
  assert.deepEqual(personas.find(persona => persona.id === defaultPersonaId),
    { id: 'spotr', name: 'Spotr', wakePhrase: defaultWakePhrase, cloudVoiceId: defaultCloudVoiceId });
  for (const persona of personas) {
    const transcript = { text: `HEY, ${variants[persona.id]}! log four reps` };
    assert.ok(isCloudVoiceId(persona.cloudVoiceId));
    assert.equal(afterWakePhrase(transcript, persona.wakePhrase)?.text, 'log four reps');
    for (const other of personas.filter(item => item !== persona)) {
      assert.equal(afterWakePhrase(transcript, other.wakePhrase), null);
    }
  }
});

test('Spotr aliases cannot wake a non-Spotr persona or custom phrase', () => {
  for (const phrase of ['hey coach', 'hey river', 'okay lift buddy']) {
    assert.equal(afterWakePhrase({ text: `${phrase}, log six reps` }, phrase)?.text, 'log six reps');
    for (const alias of ['hey spotr', 'hey spotter', 'hey spot her', 'hey spotted', 'a spotter', 'hey sporter']) {
      assert.equal(afterWakePhrase({ text: `${alias}, log six reps` }, phrase), null);
    }
  }
});
