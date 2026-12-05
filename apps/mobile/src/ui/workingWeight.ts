import type { WorkingWeight } from '@spotr/domain';

export const workingWeightKey = 'spotr.workingWeight.v1';
export type SavedWorkingWeight = WorkingWeight & { blockId: string };

export function parseSavedWorkingWeight(raw: string | null): SavedWorkingWeight | null {
  try {
    const value = JSON.parse(raw ?? 'null') as SavedWorkingWeight | null;
    return value && typeof value.blockId === 'string' &&
      (value.weight?.unit === 'kg' || value.weight?.unit === 'lb') &&
      Number.isFinite(value.weight.value) && value.weight.value > 0 &&
      Number.isFinite(value.rir) && value.rir >= 0 && value.rir <= 4 ? value : null;
  } catch {
    return null;
  }
}
