import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routineRestLabel, routineRestOptions } from '../src/ui/routineRest.ts';

test('routine rest offers Off and half-minute increments up to ten minutes', () => {
  assert.equal(routineRestOptions[0], undefined);
  assert.equal(routineRestOptions.length, 21);
  routineRestOptions.slice(1).forEach((seconds, index) => assert.equal(seconds, (index + 1) * 30));
});

test('exercise rest labels show Off and keep the exact configured duration', () => {
  assert.equal(routineRestLabel(undefined), 'Off');
  assert.equal(routineRestLabel(0), 'Off');
  assert.equal(routineRestLabel(30), '30s');
  assert.equal(routineRestLabel(90), '1min 30s');
  assert.equal(routineRestLabel(75), '1min 15s');
  assert.equal(routineRestLabel(600), '10min 0s');
});
