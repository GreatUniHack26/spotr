import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCommand } from '@spotr/domain';
import { describeWorkingWeightConfirmation, parseSavedWorkingWeights, recordWorkingWeight, replaceWorkingWeight,
  undoWorkingWeight, workingWeightFor } from '../src/ui/workingWeight.ts';

test('restores the working weight for a workout block and rejects invalid saved data', () => {
  const saved = { blockId: 'leg-press', weight: { value: 60, unit: 'kg' }, rir: 2 };
  assert.deepEqual(parseSavedWorkingWeights(JSON.stringify(saved)), [saved]);
  for (const raw of [null, '{', '{}', JSON.stringify({ ...saved, rir: -1 }), JSON.stringify({ ...saved, weight: { value: 0, unit: 'kg' } })]) {
    assert.deepEqual(parseSavedWorkingWeights(raw), []);
  }
});

test('undo restores working weights before set undo and respects newer workout actions', () => {
  const undo = parseCommand({ text: 'undo' }, []).intent;
  const undoSet = parseCommand({ text: 'undo last set' }, []).intent;
  const first = recordWorkingWeight({ blockId: 'leg-press', weight: { value: 60, unit: 'kg' }, rir: 2 }, null, 'set-1');
  const second = recordWorkingWeight({ ...first, weight: { value: 65, unit: 'kg' } }, first, 'set-1');
  const reloaded = workingWeightFor(parseSavedWorkingWeights(JSON.stringify([second])), 'leg-press');
  assert.equal(undoWorkingWeight(undo, reloaded, 'leg-press', 'set-2'), undefined);
  assert.equal(undoWorkingWeight(undoSet, reloaded, 'leg-press', 'set-1'), undefined);
  assert.equal(undoWorkingWeight(undo, reloaded, 'another-block', 'set-1'), undefined);
  assert.deepEqual(undoWorkingWeight(undo, reloaded, 'leg-press', 'set-1'), first);
  assert.equal(undoWorkingWeight(undo, first, 'leg-press', 'set-1'), null);
});

test('undoing a new working weight and exercise switch preserves the earlier block’s working weight and undo history', () => {
  const undo = parseCommand({ text: 'undo' }, []).intent;
  const legPress = { blockId: 'leg-press', weight: { value: 60, unit: 'kg' }, rir: 2 };
  const squat = { blockId: 'squat', weight: { value: 40, unit: 'kg' }, rir: 2 };
  const initial = recordWorkingWeight(legPress, null, 'start-leg-press');
  const updated = recordWorkingWeight({ ...legPress, weight: { value: 65, unit: 'kg' } }, initial, 'start-leg-press');
  let saved = parseSavedWorkingWeights(JSON.stringify(updated));
  saved = replaceWorkingWeight(saved, squat.blockId, recordWorkingWeight(squat, workingWeightFor(saved, squat.blockId), 'start-squat'));
  saved = parseSavedWorkingWeights(JSON.stringify(saved));
  const restored = undoWorkingWeight(undo, workingWeightFor(saved, squat.blockId), squat.blockId, 'start-squat');
  assert.equal(restored, null);
  saved = replaceWorkingWeight(saved, squat.blockId, restored);
  assert.equal(undoWorkingWeight(undo, workingWeightFor(saved, squat.blockId), squat.blockId, 'start-squat'), undefined);
  const afterSwitchUndo = workingWeightFor(saved, legPress.blockId);
  assert.deepEqual(afterSwitchUndo, updated);
  assert.deepEqual(undoWorkingWeight(undo, afterSwitchUndo, legPress.blockId, 'start-leg-press'), initial);
});

test('a high-load confirmation identifies the weight, unit, and exercise', () => {
  const weight = { blockId: 'leg-press', weight: { value: 9999, unit: 'kg' }, rir: 2 };
  assert.equal(describeWorkingWeightConfirmation({ weight, exercise: 'Leg Press' }),
    '9999 kg is unusually high for Leg Press. Set it as your working weight?');
});
