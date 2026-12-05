import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProfileSettings } from '../src/ui/profileSettings.ts';

test('profile defaults never assume bodyweight or sex', () => {
  for (const value of [null, '', 'bad json', '{}', 'null', '{"bodyweightKg":0,"comparisonSex":"unknown"}']) {
    assert.deepEqual(parseProfileSettings(value), { bodyweightKg: null, comparisonSex: null });
  }
});
test('valid comparison details survive reload and invalid details remain unranked', () => {
  const saved = { bodyweightKg: 75.5, comparisonSex: 'female' };
  assert.deepEqual(parseProfileSettings(JSON.stringify(saved)), saved);
  assert.equal(parseProfileSettings('{"bodyweightKg":"75"}').bodyweightKg, null);
  assert.equal(parseProfileSettings('{"bodyweightKg":501}').bodyweightKg, null);
});
