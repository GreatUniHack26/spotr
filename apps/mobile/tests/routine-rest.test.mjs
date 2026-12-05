import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routineRestLabel, routineRestOptions } from '../src/ui/routineRest.ts';

test('routine rest offers inheritance and half-minute increments up to ten minutes', () => {
  assert.equal(routineRestOptions[0], undefined);
  assert.equal(routineRestOptions.length, 21);
  routineRestOptions.slice(1).forEach((seconds, index) => assert.equal(seconds, (index + 1) * 30));
});

test('routine rows distinguish inherited and explicit durations, preserving custom values', () => {
  assert.equal(routineRestLabel(undefined, 90), 'Default (1:30)');
  assert.equal(routineRestLabel(undefined, 120), 'Default (2:00)');
  assert.equal(routineRestLabel(90, 90), '1:30');
  assert.equal(routineRestLabel(75, 90), '1:15');
  assert.equal(routineRestLabel(0, 90), '0:00');
  assert.equal(routineRestLabel(600, 90), '10:00');
});
