import { metricsFor, type Projection } from '@spotr/domain';

export function workoutActivity(state: Projection | null, listening: string) {
  if (!state || state.archived || state.workout.status !== 'active') return null;
  const startedAt = Date.parse(state.workout.started_at);
  if (!Number.isFinite(startedAt)) return null;
  const block = state.activeBlock;
  const sets = block ? state.sets.filter(set =>
    set.record.block_id === block.id && set.record.status === 'completed') : [];
  const last = sets.at(-1);
  const metrics = last && metricsFor(last.record);
  const lastSet = metrics?.reps === undefined ? null : metrics.weight
    ? `${metrics.reps} × ${metrics.weight.value} ${metrics.weight.unit}` : `${metrics.reps} reps`;
  const restEndsAt = Math.max(0, ...state.timers.filter(timer => timer.status === 'running' &&
    (!timer.block_id || timer.block_id === block?.id)).flatMap(timer => {
    const end = Date.parse(timer.started_at) + timer.duration_seconds * 1000;
    return Number.isFinite(end) && end > Date.now() ? [end] : [];
  }));
  return {
    workoutId: state.streamId,
    exercise: block?.exercise_name ?? 'Workout',
    lastSet,
    setCount: sets.length,
    listening,
    startedAt,
    restEndsAt: restEndsAt || null,
  };
}
