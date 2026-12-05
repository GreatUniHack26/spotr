import { metricsFor, type Metrics, type SetRecord } from '@spotr/domain';
import { displayMetrics, weightText, type WeightUnit } from '../workoutPresentation.ts';

type Weight = NonNullable<Metrics['weight']>;
export type SetDraft = { unit: WeightUnit; weight: string; reps: string; sourceWeight: Weight | null; fallbackWeight?: Weight | null; followWorkingWeight?: boolean };

function typedWeight(text: string, unit: WeightUnit): Weight | null {
  const normalized = text.trim().replace(',', '.');
  const value = Number(normalized);
  return /^\d+(\.\d+)?$/.test(normalized) && Number.isFinite(value) ? { value, unit } : null;
}

/** Displayed conversions are approximate; an untouched prefill retains its exact load. */
export function createSetDraft(record: SetRecord | undefined, unit: WeightUnit, workingWeight?: Weight): SetDraft {
  const previous = record ? metricsFor(record) : { reps: 0 };
  const metrics = { ...previous, ...(workingWeight ? { weight: workingWeight } : {}) };
  const shown = displayMetrics(metrics, unit);
  const reps = record?.status === 'planned' ? record.targets?.find(target => target.code === 'reps')?.value : record ? metrics.reps : undefined;
  return { unit, weight: shown.weight ? weightText(shown.weight.value) : '', reps: reps === undefined ? '' : String(reps), sourceWeight: metrics.weight ? { ...metrics.weight } : null, fallbackWeight: previous.weight ? { ...previous.weight } : null };
}

/** Derive the chosen-unit view without dropping edits or round-tripping their source. */
export function presentSetDraft(draft: SetDraft, unit: WeightUnit, workingWeight?: Weight | null): SetDraft {
  // undefined keeps the static prefill API; null means the live working weight was removed.
  const followWorking = draft.followWorkingWeight !== false && workingWeight !== undefined;
  if (draft.unit === unit && !followWorking) return draft;
  const sourceWeight = followWorking ? workingWeight ?? draft.fallbackWeight ?? null : draft.sourceWeight ?? typedWeight(draft.weight, draft.unit);
  const shown = sourceWeight && displayMetrics({ weight: sourceWeight, reps: 0 }, unit).weight;
  return { ...draft, unit, weight: shown ? weightText(shown.value) : followWorking ? '' : draft.weight, sourceWeight };
}

export function setDraftMetrics(draft: SetDraft): Metrics | null {
  const weight = typedWeight(draft.weight, draft.unit);
  const reps = Number(draft.reps);
  if (!weight || !/^\d+$/.test(draft.reps) || !Number.isSafeInteger(reps) || reps <= 0) return null;
  return { weight: draft.sourceWeight ? { ...draft.sourceWeight } : weight, reps };
}
