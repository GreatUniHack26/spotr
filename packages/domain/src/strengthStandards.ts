export type ComparisonSex = 'male' | 'female';
export type RankingInput = { bodyweightKg: number; comparisonSex: ComparisonSex };
export type StrengthRank = { tier: string; percentileFloor: number; ratio: number; sourceUrl: string };

const tiers = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'] as const;
const percentiles = [5, 20, 50, 80, 95] as const;

// Published bodyweight-ratio thresholds, not a live global leaderboard or general-population norms.
export const strengthBenchmarks = [
  { group: 'chest', name: 'Barbell Bench Press - Medium Grip', slug: 'bench-press', male: [0.5, 1, 1.25, 1.5, 2], female: [0.3, 0.5, 0.75, 1.1, 1.45] },
  { group: 'quads', name: 'Barbell Squat', slug: 'squat', male: [0.75, 1.25, 1.75, 2.25, 2.75], female: [0.5, 0.75, 1.25, 1.75, 2.25] },
  { group: 'back', name: 'Bent Over Barbell Row', slug: 'bent-over-row', male: [0.5, 0.75, 1, 1.5, 1.75], female: [0.3, 0.45, 0.7, 0.95, 1.25] },
  { group: 'shoulders', name: 'Standing Military Press', slug: 'shoulder-press', male: [0.35, 0.55, 0.8, 1.05, 1.35], female: [0.2, 0.35, 0.5, 0.7, 0.95] },
  { group: 'biceps', name: 'Barbell Curl', slug: 'barbell-curl', male: [0.25, 0.4, 0.6, 0.8, 1.05], female: [0.1, 0.25, 0.4, 0.55, 0.75] },
  { group: 'triceps', name: 'Lying Triceps Press', slug: 'lying-tricep-extension', male: [0.2, 0.35, 0.55, 0.75, 1], female: [0.1, 0.2, 0.3, 0.5, 0.65] },
] as const;

/** Replace this source with a consented aggregate service without changing the profile projection. */
export interface RankingSource {
  id: string;
  label: string;
  rank(exerciseName: string, oneRepMaxKg: number, input: RankingInput): StrengthRank | null;
}

export const publishedStrengthStandards: RankingSource = {
  id: 'strength-level-bodyweight-v1',
  label: 'Strength Level reference',
  rank(exerciseName, oneRepMaxKg, input) {
    if (!Number.isFinite(oneRepMaxKg) || oneRepMaxKg <= 0 || !Number.isFinite(input.bodyweightKg) || input.bodyweightKg <= 0) return null;
    const benchmark = strengthBenchmarks.find(item => item.name === exerciseName);
    if (!benchmark || !['male', 'female'].includes(input.comparisonSex)) return null;
    const ratio = oneRepMaxKg / input.bodyweightKg;
    const thresholds = benchmark[input.comparisonSex];
    // Unit conversions can put an exact cutoff a few floating-point ULPs below it.
    const index = thresholds.filter(value => ratio >= value ||
      value - ratio <= 4 * Number.EPSILON * Math.max(1, value, ratio)).length - 1;
    return {
      tier: index < 0 ? 'Below beginner' : tiers[index],
      percentileFloor: index < 0 ? 0 : percentiles[index], ratio,
      sourceUrl: `https://strengthlevel.com/strength-standards/${benchmark.slug}/kg`,
    };
  },
};
