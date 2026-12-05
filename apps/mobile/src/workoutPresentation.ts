import { defaultConfidence, metricsFor, type Metrics, type Projection, type SetRecord } from '@spotr/domain';

export type WeightUnit = 'kg' | 'lb';

/** Convert only the view/parser context; event records retain their entered units. */
export function metricsInUnit(record: SetRecord, unit: WeightUnit) {
  return convertMetrics(metricsFor(record), unit);
}

export function convertMetrics(metrics: Metrics, unit: WeightUnit) {
  if (!metrics.weight || metrics.weight.unit === unit) return metrics;
  const kilograms = metrics.weight.value * (metrics.weight.unit === 'lb' ? 0.45359237 : 1);
  return { ...metrics, weight: { value: unit === 'kg' ? kilograms : kilograms / 0.45359237, unit } };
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
