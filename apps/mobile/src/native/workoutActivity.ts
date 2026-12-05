import type { Projection } from '@spotr/domain';
import { displayMetricsFor, weightText, type WeightUnit } from '../workoutPresentation.ts';

export function workoutActivity(state: Projection | null, listening: string, unit: WeightUnit = 'kg') {
  if (!state || state.archived || state.workout.status !== 'active') return null;
  const startedAt = Date.parse(state.workout.started_at);
  if (!Number.isFinite(startedAt)) return null;
  const block = state.activeBlock;
  const sets = block ? state.sets.filter(set =>
    set.record.block_id === block.id && set.record.status === 'completed') : [];
  const last = sets.at(-1);
  const metrics = last && displayMetricsFor(last.record, unit);
  const lastSet = metrics?.reps === undefined ? null : metrics.weight
    ? `${metrics.reps} × ${weightText(metrics.weight.value)} ${unit}` : `${metrics.reps} reps`;
  const restEndsAt = Math.max(0, ...state.timers.filter(timer => timer.status === 'running' &&
    (!timer.block_id || timer.block_id === block?.id)).flatMap(timer => {
    const end = Date.parse(timer.started_at) + timer.duration_seconds * 1000;
    return Number.isFinite(end) && end > Date.now() ? [end] : [];
  }));
  return {
    workoutId: state.streamId,
    exercise: block?.exercise_name ?? 'Workout',
    ...(state.nextExercise && { nextExercise: state.nextExercise.exercise_name }),
    lastSet,
    setCount: sets.length,
    listening,
    startedAt,
    restEndsAt: restEndsAt || null,
  };
}
