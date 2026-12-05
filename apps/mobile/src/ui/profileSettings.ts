import type { ComparisonSex } from '@spotr/domain';

export type ProfileSettings = { bodyweightKg: number | null; comparisonSex: ComparisonSex | null };
export const emptyProfile: ProfileSettings = { bodyweightKg: null, comparisonSex: null };

type WeightUnit = 'kg' | 'lb';
export type BodyweightDraft = { value: string; unit: WeightUnit; sourceKg: number | null };
export function createBodyweightDraft(kg: number | null, unit: WeightUnit): BodyweightDraft {
  return { value: kg === null ? '' : String(Number((kg / (unit === 'lb' ? 0.45359237 : 1)).toFixed(2))), unit, sourceKg: kg };
}
export function bodyweightDraftKg(draft: BodyweightDraft): number | null {
  if (draft.sourceKg !== null) return draft.sourceKg;
  const value = Number(draft.value.trim().replace(',', '.'));
  return draft.value.trim() && Number.isFinite(value) ? value * (draft.unit === 'lb' ? 0.45359237 : 1) : null;
}
/** Unit changes affect the editor's view, never the meaning of an unsaved number. */
export function presentBodyweightDraft(draft: BodyweightDraft, unit: WeightUnit): BodyweightDraft {
  if (draft.unit === unit) return draft;
  const kg = bodyweightDraftKg(draft);
  return kg === null ? { ...draft, unit } : createBodyweightDraft(kg, unit);
}

export function parseProfileSettings(value: string | null): ProfileSettings {
  try {
    const saved = JSON.parse(value ?? 'null');
    return {
      bodyweightKg: typeof saved?.bodyweightKg === 'number' && Number.isFinite(saved.bodyweightKg) && saved.bodyweightKg >= 20 && saved.bodyweightKg <= 500 ? saved.bodyweightKg : null,
      comparisonSex: saved?.comparisonSex === 'male' || saved?.comparisonSex === 'female' ? saved.comparisonSex : null,
    };
  } catch { return { ...emptyProfile }; }
}
