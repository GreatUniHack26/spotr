import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterWakePhrase, defaultWakePhrase } from '../src/index.ts';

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
