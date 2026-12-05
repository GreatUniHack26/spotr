import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSetDraft, presentSetDraft, setDraftMetrics } from '../src/ui/setDraft.ts';

const previous = { actual: [{ code: 'weight', value: 57, unit: 'kg' }, { code: 'reps', value: 8, unit: 'rep' }] };
test('a suggested working weight prefills a new draft without rounding its saved load', () => {
  const working = { value: 62, unit: 'kg' };
  const draft = createSetDraft(previous, 'lb', working);
  assert.equal(draft.weight, '135');
  assert.deepEqual(setDraftMetrics(draft), { weight: working, reps: 8 });
  const planned = { status: 'planned', actual: [], targets: [{ code: 'reps', value: 10, unit: 'rep' }] };
  assert.deepEqual(setDraftMetrics(createSetDraft(planned, 'kg', working)), { weight: working, reps: 10 });
});
test('accepting a rounded prefill or editing only its reps preserves the original load exactly', () => {
  const original = structuredClone(previous);
  const draft = createSetDraft(previous, 'lb');
  assert.equal(draft.weight, '125');
  assert.deepEqual(setDraftMetrics(draft), { weight: { value: 57, unit: 'kg' }, reps: 8 });
  assert.deepEqual(setDraftMetrics({ ...draft, reps: '7' }), { weight: { value: 57, unit: 'kg' }, reps: 7 });
  assert.deepEqual(previous, original);
});

test('explicitly edited weights use the chosen unit, rather than the old prefill', () => {
  const draft = createSetDraft(previous, 'lb');
  assert.deepEqual(setDraftMetrics({ ...draft, weight: '130', sourceWeight: null }), { weight: { value: 130, unit: 'lb' }, reps: 8 });
});

test('unit changes retain draft values and reps without silently changing the physical load', () => {
  const draft = { ...createSetDraft(undefined, 'kg'), weight: '60', reps: '7' };
  const pounds = presentSetDraft(draft, 'lb');
  assert.equal(pounds.weight, '130'); assert.equal(pounds.reps, '7');
  assert.deepEqual(setDraftMetrics(pounds), { weight: { value: 60, unit: 'kg' }, reps: 7 });
  const returned = presentSetDraft(pounds, 'kg');
  assert.equal(returned.weight, '60'); assert.equal(returned.reps, '7');
  assert.deepEqual(setDraftMetrics(returned), setDraftMetrics(draft));
});

test('empty and invalid drafts survive unit changes; zero and decimal comma remain valid', () => {
  const empty = presentSetDraft(createSetDraft(undefined, 'kg'), 'lb');
  assert.equal(empty.weight, ''); assert.equal(setDraftMetrics(empty), null);
  const invalid = presentSetDraft({ ...empty, weight: '.', reps: '8' }, 'kg');
  assert.equal(invalid.weight, '.'); assert.equal(invalid.reps, '8'); assert.equal(setDraftMetrics(invalid), null);
  for (const [text, value] of [['0', 0], ['2,5', 2.5]]) assert.deepEqual(setDraftMetrics({ ...empty, weight: text, reps: '8' }), { weight: { value, unit: 'lb' }, reps: 8 });
});
