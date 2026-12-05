// Zourdos et al. (2016) anchor RPE 10 at no reps left and RPE 8 at two reps left.
export const rpeToRir = (rpe: number) => Number.isFinite(rpe) && rpe >= 6 && rpe <= 10 ? 10 - rpe : undefined;

export function oneRepMaxEstimates(load: number, repsToFailure: number) {
  if (!Number.isFinite(load) || load <= 0 || !Number.isFinite(repsToFailure) || repsToFailure < 1 || repsToFailure > 12) return undefined;
  const r = repsToFailure;
  if (r === 1) return { epley: load, brzycki: load, lombardi: load, mayhew: load, wathan: load, oConner: load };
  return {
    epley: load * (1 + r / 30),
    brzycki: load * 36 / (37 - r),
    lombardi: load * r ** 0.10,
    mayhew: 100 * load / (52.2 + 41.9 * Math.exp(-0.055 * r)),
    wathan: 100 * load / (48.8 + 53.8 * Math.exp(-0.075 * r)),
    oConner: load * (1 + 0.025 * r),
  };
}

export function estimatedOneRepMax(load: number, reps: number, rir = 0) {
  const estimates = oneRepMaxEstimates(load, reps + rir);
  if (!estimates) return undefined;
  const ordered = Object.values(estimates).sort((a, b) => a - b);
  return (ordered[2] + ordered[3]) / 2;
}

// NSCA load–repetition relationship (Haff & Triplett, 2016), not a guarantee for an individual.
const repPercentages = [100, 95, 93, 90, 87, 85, 83, 80, 77, 75, 72, 70];

export function percentOneRepMax(reps: number, rir = 0) {
  const total = Math.ceil(reps + rir);
  return Number.isFinite(total) && total >= 1 ? repPercentages[total - 1] : undefined;
}

export function repsAtLoad(load: number, oneRepMax: number, rir: number) {
  if (!Number.isFinite(load) || load <= 0 || !Number.isFinite(oneRepMax) || oneRepMax <= 0 || !Number.isFinite(rir) || rir < 0) return undefined;
  const capacity = repPercentages.filter(percent => load / oneRepMax * 100 <= percent + 1e-6).length;
  return Math.max(0, Math.floor(capacity - rir));
}

export function progressiveLoad(weight: number, step: number) {
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(step) || step <= 0) return undefined;
  // ACSM (2009) recommends a 2–10% increase when the athlete exceeds their rep goal.
  const increase = Math.ceil((weight * 0.02 - 1e-9) / step) * step;
  return increase <= weight * 0.10 + 1e-9 ? weight + increase : undefined;
}
