import { defaultExerciseCatalogue } from './exercises.ts';
import { exerciseMuscles } from './exerciseMuscles.ts';
import { publishedStrengthStandards, strengthBenchmarks, type RankingInput, type RankingSource, type StrengthRank } from './strengthStandards.ts';
import { metricsFor, replay, type Projection, type SetRecord, type WorkoutEvent } from './workout.ts';

export const muscleGroups = [
  ['chest', 'Chest'], ['back', 'Back'], ['shoulders', 'Shoulders'], ['biceps', 'Biceps'],
  ['triceps', 'Triceps'], ['quads', 'Quads'], ['hamstrings', 'Hamstrings'], ['glutes', 'Glutes'],
  ['calves', 'Calves'], ['core', 'Core'], ['forearms', 'Forearms'], ['hips', 'Hips'], ['neck', 'Neck'],
] as const;
const catalogueById = new Map(defaultExerciseCatalogue.map(item => [item.id, item]));

export function estimatedOneRepMaxKg(set: SetRecord) {
  const metrics = metricsFor(set);
  if (set.status !== 'completed' || !['working', 'failure'].includes(set.set_type) || set.review_state === 'check_me' ||
      !metrics.weight || !Number.isFinite(metrics.weight.value) || metrics.weight.value <= 0 ||
      !Number.isInteger(metrics.reps) || metrics.reps < 1 || metrics.reps > 10) return null;
  const kg = metrics.weight.value * (metrics.weight.unit === 'lb' ? 0.45359237 : 1);
  return metrics.reps === 1 ? kg : kg * (1 + metrics.reps / 30);
}

export function workoutVolumeKg(state: Projection) {
  return state.sets.reduce((sum, { record }) => {
    if (record.status !== 'completed' || record.review_state === 'check_me') return sum;
    const { weight, reps } = metricsFor(record);
    return sum + (weight && Number.isFinite(weight.value) && weight.value > 0 && Number.isFinite(reps) && reps > 0
      ? weight.value * (weight.unit === 'lb' ? 0.45359237 : 1) * reps : 0);
  }, 0);
}

export function workoutHistory(events: readonly WorkoutEvent[]) {
  const streams = new Map<string, WorkoutEvent[]>();
  for (const event of events) {
    const group = streams.get(event.stream_id) ?? [];
    group.push(event);
    streams.set(event.stream_id, group);
  }
  return [...streams].flatMap(([id, stream]) => {
    const state = replay(stream, id);
    return state && !state.archived ? [state] : [];
  }).sort((a, b) => Date.parse(b.workout.started_at) - Date.parse(a.workout.started_at) || a.streamId.localeCompare(b.streamId));
}

export function profileSummary(events: readonly WorkoutEvent[], input: RankingInput | null, now = Date.now(), source: RankingSource = publishedStrengthStandards) {
  const workouts = workoutHistory(events);
  const history = workouts.filter(state => state.workout.status !== 'active');
  const completed = history.filter(state => state.workout.status === 'completed');
  const groups = muscleGroups.map(([id, label]) => ({ id, label, sets: 0, volumeKg: 0,
    benchmark: strengthBenchmarks.find(item => item.group === id)?.name,
    bestKg: 0, rank: null as StrengthRank | null,
  }));
  let unmappedSets = 0;
  for (const state of completed) {
    const blocks = new Map(state.blocks.map(block => [block.id, block]));
    for (const { record } of state.sets) {
      // Finishing an old session today must not make its old lifts current.
      // Imports without per-set dates conservatively use the workout start.
      const performedAt = Date.parse(record.performed_at ?? state.workout.started_at);
      if (!Number.isFinite(performedAt) || performedAt < now - 90 * 86400000 || performedAt > now) continue;
      if (record.status !== 'completed' || record.set_type === 'warmup' || record.review_state === 'check_me') continue;
      const block = blocks.get(record.block_id);
      if (!block || block.category !== 'strength') continue;
      const muscles = exerciseMuscles[block.exercise_id] ?? [];
      if (!muscles.length) unmappedSets++;
      const { weight, reps } = metricsFor(record);
      const kg = weight ? weight.value * (weight.unit === 'lb' ? 0.45359237 : 1) : 0;
      const e1rm = estimatedOneRepMaxKg(record);
      // Match a known catalogue ID, never a custom exercise's user-supplied name.
      const canonical = catalogueById.get(block.exercise_id);
      for (const group of groups.filter(item => muscles.includes(item.id))) {
        group.sets++;
        if (Number.isFinite(kg) && kg > 0 && Number.isFinite(reps) && reps > 0) group.volumeKg += kg * reps;
        if (canonical?.name === group.benchmark && e1rm && e1rm > group.bestKg) group.bestKg = e1rm;
      }
    }
  }
  for (const group of groups) {
    if (input && group.bestKg && group.benchmark) group.rank = source.rank(group.benchmark, group.bestKg, input);
  }
  return { history, active: workouts.find(state => state.workout.status === 'active'), groups, unmappedSets,
    completedCount: history.filter(state => state.workout.status === 'completed').length,
    totalSets: history.filter(state => state.workout.status === 'completed').reduce((sum, state) => sum + state.sets.filter(set => set.record.status === 'completed').length, 0),
    volumeKg: history.filter(state => state.workout.status === 'completed').reduce((sum, state) => sum + workoutVolumeKg(state), 0),
    rankingSource: source.label,
  };
}
