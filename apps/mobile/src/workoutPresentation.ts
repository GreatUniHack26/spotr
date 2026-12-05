import { buildCoachHistory, coachTarget, defaultConfidence, defaultExerciseCatalogue, metricsFor, plannedReps,
  type Metrics, type Projection, type SetRecord, type Weight, type WorkoutEvent } from '@spotr/domain';

export type WeightUnit = 'kg' | 'lb';

function weightInUnit(weight: Weight, unit: WeightUnit): Weight {
  if (weight.unit === unit) return weight;
  const kilograms = weight.value * (weight.unit === 'lb' ? 0.45359237 : 1);
  return { value: unit === 'kg' ? kilograms : kilograms / 0.45359237, unit };
}

/** Convert only the view/parser context; event records retain their entered units. */
export function metricsInUnit(record: SetRecord, unit: WeightUnit) {
  return convertMetrics(metricsFor(record), unit);
}

export function convertMetrics(metrics: Metrics, unit: WeightUnit) {
  if (!metrics.weight || metrics.weight.unit === unit) return metrics;
  return { ...metrics, weight: weightInUnit(metrics.weight, unit) };
}

export function historicalTargetWeight(
  exerciseId: string, events: readonly WorkoutEvent[], streamId: string, unit: WeightUnit,
): Weight | undefined {
  const history = buildCoachHistory(events, streamId);
  const exercise = defaultExerciseCatalogue.find(candidate => candidate.id === exerciseId);
  if (exercise) return coachTarget(exercise, history, unit)?.weight;
  for (const session of history.get(exerciseId) ?? []) {
    for (let index = session.metrics.length - 1; index >= 0; index--) {
      const weight = session.metrics[index].weight;
      if (weight) return weightInUnit(weight, unit);
    }
  }
}

/** Practical plates for converted display only; parsing and stored events stay exact. */
export function displayMetrics(metrics: Metrics, unit: WeightUnit) {
  const converted = convertMetrics(metrics, unit);
  if (!converted.weight || metrics.weight?.unit === unit) return converted;
  const increment = unit === 'kg' ? defaultConfidence.kgIncrement : defaultConfidence.lbIncrement;
  const rounded = Math.round(converted.weight.value / increment) * increment;
  return { ...converted, weight: { unit, value: rounded || converted.weight.value } };
}
export function displayMetricsFor(record: SetRecord, unit: WeightUnit) { return displayMetrics(metricsFor(record), unit); }

export function weightText(value: number) {
  return String(Number(value.toFixed(2)));
}

/** Never round-trip the canonical weight before confidence/jump comparisons. */
export function commandMetricContext(record: SetRecord | undefined, unit: WeightUnit) {
  return {
    canonical: record ? metricsFor(record) : undefined,
    preferred: record ? metricsInUnit(record, unit) : undefined,
  };
}

function nextPlannedSet(state: Projection, blockIds: ReadonlySet<string>): SetRecord | undefined {
  return state.sets.find(({ record }) => record.status === 'planned' && blockIds.has(record.block_id))?.record;
}

function plannedSetWeight(set: SetRecord | undefined): Weight | undefined {
  const weight = set?.targets.find(target => target.code === 'weight');
  if (weight && (weight.unit === 'kg' || weight.unit === 'lb')) return { value: weight.value, unit: weight.unit };
}

export function nextPlannedWeight(state: Projection, blockIds: ReadonlySet<string>): Weight | undefined {
  return plannedSetWeight(nextPlannedSet(state, blockIds));
}

export function activeExerciseTarget(
  state: Projection, blockId: string, coachText: string, workingWeight: Weight | undefined,
  historyWeight: () => Weight | undefined,
): { text: string; weight: Weight | undefined } {
  if (workingWeight) return { text: coachText, weight: workingWeight };
  const set = nextPlannedSet(state, new Set([blockId]));
  const weight = plannedSetWeight(set);
  if (set?.set_type === 'failure') return { text: 'Next set: to failure.', weight };
  if (set?.targets.some(target => target.code === 'reps')) return { text: `Aim for ${plannedReps(set)} reps.`, weight };
  return { text: coachText, weight: weight ?? historyWeight() };
}

export function workoutExercises(state: Projection) {
  const groups = new Map<string, { exerciseId: string; name: string }>();
  for (const block of state.blocks) groups.set(block.exercise_id, { exerciseId: block.exercise_id, name: block.exercise_name });
  return [...groups.values()];
}

/** Keep visit boundaries for Previous, but present all visits in one exercise table. */
export function exerciseSetRows(state: Projection, exerciseId: string) {
  const visits = state.blocks.filter(block => block.exercise_id === exerciseId);
  return visits.flatMap((block, visitIndex) => {
    const sets = state.sets.filter(set => set.record.block_id === block.id);
    const previous = state.sets.filter(set => set.record.block_id === visits[visitIndex - 1]?.id);
    return sets.map(({ record }, index) => ({ record, previous: previous[index]?.record }));
  });
}

export function exerciseSetSummary(state: Projection, exerciseId: string, unit: WeightUnit) {
  const rows = exerciseSetRows(state, exerciseId);
  const latest = rows.filter(({ record }) => record.status === 'completed').at(-1);
  return {
    latest: latest ? displayMetricsFor(latest.record, unit) : null,
    planned: rows.filter(({ record }) => record.status === 'planned').length,
  };
}
