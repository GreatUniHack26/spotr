import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCommandResult } from '../../../packages/domain/src/voice.ts';
import { defaultExerciseCatalogue } from '../../../packages/domain/src/exercises.ts';
import { loggingExamples } from '../src/ui/onboarding.ts';

test('every displayed onboarding example resolves to its exact exercise and set', () => {
  for (const example of loggingExamples) {
    const parsed = parseCommandResult({ text: example.text }, defaultExerciseCatalogue);
    assert.equal(parsed?.intent?.kind, 'log', example.text);
    assert.equal(parsed.intent.exercise?.name, example.exercise);
    assert.deepEqual(parsed.intent.metrics, { weight: { value: example.weight, unit: 'kg' }, reps: example.reps });
  }
});
