import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSavedWorkingWeight } from '../src/ui/workingWeight.ts';

test('restores the working weight for a workout block and rejects invalid saved data', () => {
  const saved = { blockId: 'leg-press', weight: { value: 60, unit: 'kg' }, rir: 2 };
  assert.deepEqual(parseSavedWorkingWeight(JSON.stringify(saved)), saved);
  for (const raw of [null, '{', '{}', JSON.stringify({ ...saved, rir: -1 }), JSON.stringify({ ...saved, weight: { value: 0, unit: 'kg' } })]) {
    assert.equal(parseSavedWorkingWeight(raw), null);
  }
});
