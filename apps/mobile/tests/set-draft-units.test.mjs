import assert from 'node:assert/strict';
import test from 'node:test';
import { createSetDraft, presentSetDraft, setDraftMetrics } from '../src/ui/setDraft.ts';

test('an unsaved set keeps its entered unit across Settings changes and subsequent edits', () => {
  const draft = { ...createSetDraft(undefined, 'kg'), weight: '47.5', reps: '9' };
  const pounds = presentSetDraft(draft, 'lb');
  assert.equal(pounds.weight, '105');
  assert.deepEqual(setDraftMetrics(pounds), { weight: { value: 47.5, unit: 'kg' }, reps: 9 });
  assert.equal(presentSetDraft(pounds, 'kg').weight, '47.5');
  assert.deepEqual(setDraftMetrics({ ...pounds, weight: '107.5', sourceWeight: null }), { weight: { value: 107.5, unit: 'lb' }, reps: 9 });
  assert.equal(draft.weight, '47.5');
});

test('working-weight changes refresh pristine prefills but never replace explicitly typed loads', () => {
  const draft = { ...createSetDraft(undefined, 'kg', { value: 80, unit: 'kg' }), reps: '8' };
  const working = { value: 85, unit: 'kg' };
  assert.deepEqual(setDraftMetrics(presentSetDraft(draft, 'kg', working)), { weight: working, reps: 8 });
  const explicit = { ...draft, weight: '82.5', sourceWeight: null, followWorkingWeight: false };
  assert.deepEqual(setDraftMetrics(presentSetDraft(explicit, 'lb', working)), { weight: { value: 82.5, unit: 'kg' }, reps: 8 });
  const empty = { ...createSetDraft(undefined, 'kg'), reps: '6' };
  assert.deepEqual(setDraftMetrics(presentSetDraft(empty, 'kg', working)), { weight: working, reps: 6 });
});

test('undoing the first working weight clears an implicit prefill, not an explicitly edited load', () => {
  const working = { value: 85, unit: 'kg' };
  const shown = presentSetDraft(createSetDraft(undefined, 'kg'), 'kg', working);
  const withReps = { ...shown, reps: '8' };
  const undone = presentSetDraft(withReps, 'kg', null);
  assert.equal(undone.weight, '');
  assert.equal(undone.reps, '8');
  assert.equal(setDraftMetrics(undone), null);
  const edited = { ...withReps, weight: '82.5', sourceWeight: null, followWorkingWeight: false };
  assert.deepEqual(setDraftMetrics(presentSetDraft(edited, 'kg', null)), { weight: { value: 82.5, unit: 'kg' }, reps: 8 });
});
