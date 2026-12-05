import assert from 'node:assert/strict';
import test from 'node:test';
import { bodyweightDraftKg, createBodyweightDraft, parseProfileSettings, presentBodyweightDraft } from '../src/ui/profileSettings.ts';

test('profile defaults never assume bodyweight or sex', () => {
  for (const value of [null, '', 'bad json', '{}', 'null', '{"bodyweightKg":0,"comparisonSex":"unknown"}']) {
    assert.deepEqual(parseProfileSettings(value), { bodyweightKg: null, comparisonSex: null });
  }
});

test('unit changes preserve the meaning of unsaved bodyweight and untouched source precision', () => {
  const draft = { value: '80', unit: 'kg', sourceKg: null };
  const pounds = presentBodyweightDraft(draft, 'lb');
  assert.equal(pounds.value, '176.37');
  assert.equal(bodyweightDraftKg(pounds), 80);
  assert.equal(presentBodyweightDraft(pounds, 'kg').value, '80');
  assert.equal(bodyweightDraftKg(createBodyweightDraft(80.123456, 'lb')), 80.123456);
  const edited = { ...pounds, value: '180', sourceKg: null };
  assert.equal(bodyweightDraftKg(edited), 180 * 0.45359237);
  assert.equal(bodyweightDraftKg({ ...draft, value: '' }), null);
});
test('valid comparison details survive reload and invalid details remain unranked', () => {
  const saved = { bodyweightKg: 75.5, comparisonSex: 'female' };
  assert.deepEqual(parseProfileSettings(JSON.stringify(saved)), saved);
  assert.equal(parseProfileSettings('{"bodyweightKg":"75"}').bodyweightKg, null);
  assert.equal(parseProfileSettings('{"bodyweightKg":501}').bodyweightKg, null);
});
