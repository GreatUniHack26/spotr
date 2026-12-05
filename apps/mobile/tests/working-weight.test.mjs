import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCommand } from '@spotr/domain';
import { describeWorkingWeightConfirmation, parseSavedWorkingWeight, recordWorkingWeight, undoWorkingWeight } from '../src/ui/workingWeight.ts';

test('restores the working weight for a workout block and rejects invalid saved data', () => {
  const saved = { blockId: 'leg-press', weight: { value: 60, unit: 'kg' }, rir: 2 };
  assert.deepEqual(parseSavedWorkingWeight(JSON.stringify(saved)), saved);
  for (const raw of [null, '{', '{}', JSON.stringify({ ...saved, rir: -1 }), JSON.stringify({ ...saved, weight: { value: 0, unit: 'kg' } })]) {
    assert.equal(parseSavedWorkingWeight(raw), null);
  }
});

test('undo restores working weights before set undo and respects newer workout actions', () => {
  const undo = parseCommand({ text: 'undo' }, []).intent;
  const undoSet = parseCommand({ text: 'undo last set' }, []).intent;
  const first = recordWorkingWeight({ blockId: 'leg-press', weight: { value: 60, unit: 'kg' }, rir: 2 }, null, 'set-1');
  const second = recordWorkingWeight({ ...first, weight: { value: 65, unit: 'kg' } }, first, 'set-1');
  const reloaded = parseSavedWorkingWeight(JSON.stringify(second));
  assert.equal(undoWorkingWeight(undo, reloaded, 'leg-press', 'set-2'), undefined);
  assert.equal(undoWorkingWeight(undoSet, reloaded, 'leg-press', 'set-1'), undefined);
  assert.equal(undoWorkingWeight(undo, reloaded, 'another-block', 'set-1'), undefined);
  assert.deepEqual(undoWorkingWeight(undo, reloaded, 'leg-press', 'set-1'), first);
  assert.equal(undoWorkingWeight(undo, first, 'leg-press', 'set-1'), null);
});

test('a high-load confirmation identifies the weight, unit, and exercise', () => {
  const weight = { blockId: 'leg-press', weight: { value: 9999, unit: 'kg' }, rir: 2 };
  assert.equal(describeWorkingWeightConfirmation({ weight, exercise: 'Leg Press' }),
    '9999 kg is unusually high for Leg Press. Set it as your working weight?');
});
