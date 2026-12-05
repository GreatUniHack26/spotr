import type { ComparisonSex } from '@spotr/domain';

export type ProfileSettings = { bodyweightKg: number | null; comparisonSex: ComparisonSex | null };
export const emptyProfile: ProfileSettings = { bodyweightKg: null, comparisonSex: null };

export function parseProfileSettings(value: string | null): ProfileSettings {
  try {
    const saved = JSON.parse(value ?? 'null');
    return {
      bodyweightKg: typeof saved?.bodyweightKg === 'number' && Number.isFinite(saved.bodyweightKg) && saved.bodyweightKg >= 20 && saved.bodyweightKg <= 500 ? saved.bodyweightKg : null,
      comparisonSex: saved?.comparisonSex === 'male' || saved?.comparisonSex === 'female' ? saved.comparisonSex : null,
    };
  } catch { return { ...emptyProfile }; }
}
