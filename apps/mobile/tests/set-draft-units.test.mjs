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
