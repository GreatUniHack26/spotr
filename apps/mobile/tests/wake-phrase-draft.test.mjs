import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWakePhraseDraftValid } from '../src/ui/wakePhraseDraft.ts';
import { normalizeWakePhrase } from '../src/voice/wake.ts';

test('unsupported and empty wake phrases cannot replace an active persona with the default', () => {
  for (const value of ['こんにちは', 'مرحبا', 'тренер', 'hey тренер', '１２３', '', '   ', '💪', 'x'.repeat(61)]) {
    assert.equal(isWakePhraseDraftValid(value), false, value);
  }
  assert.equal(normalizeWakePhrase('こんにちは'), 'hey spotr');
});
test('supported phrases retain their spoken words after normalization', () => {
  for (const [draft, saved] of [['Hey Coach!', 'hey coach'], [' hey—river ', 'hey river'], ['coach 42', 'coach 42']]) {
    assert.equal(isWakePhraseDraftValid(draft), true);
    assert.equal(normalizeWakePhrase(draft), saved);
  }
});
