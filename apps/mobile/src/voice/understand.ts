import { metricsFor, replay, type Projection, type WorkoutEvent } from '@spotr/domain';

/** What Claude returns for a spoken sentence (see apps/web/src/server/understand.ts). */
export type UnderstoodAction = {
  type: 'log' | 'start' | 'question' | 'answer' | 'finish' | 'undo' | 'focus' | 'discard' | 'new_workout' | 'restore' | 'remove_exercise' | 'none';
  exercise: string | null; reps: number | null; weight: number | null; unit: 'kg' | 'lb' | null;
  sets: number | null; question: 'sets_done' | 'sets_left' | 'last_set' | 'next_exercise' | 'workout_summary' | null;
  reply?: string | null;
};
export type Understood = { actions: UnderstoodAction[] };

const shortName = (name: string) => name.replace(/\s+[-–—]\s+Medium Grip$/i, '');

function setText(record: Parameters<typeof metricsFor>[0]) {
  const { reps, weight } = metricsFor(record);
  return weight ? `${Number(weight.value.toFixed(2))}${weight.unit} x${reps}` : `x${reps}`;
}

/** The workout as Claude sees it: every exercise with its sets, the active one, the last set. */
export function workoutContext(state: Projection | null, unit: 'kg' | 'lb', awaiting: string | null, recent: string[] = []) {
  // One line per exercise, in the order first done; visits to the same exercise are combined.
  const order: string[] = [];
  const byExercise = new Map<string, { name: string; done: string[]; planned: number }>();
  for (const block of state?.blocks ?? []) {
    let entry = byExercise.get(block.exercise_id);
    if (!entry) { entry = { name: shortName(block.exercise_name), done: [], planned: 0 }; byExercise.set(block.exercise_id, entry); order.push(block.exercise_id); }
    for (const { record } of state!.sets.filter(set => set.record.block_id === block.id)) {
      if (record.status === 'completed') entry.done.push(setText(record));
      else if (record.status === 'planned') entry.planned++;
    }
  }
  const exercises = order.slice(-30).map(id => {
    const { name, done, planned } = byExercise.get(id)!;
    return `${name}: ${done.length ? done.join(', ') : 'no sets yet'}${planned ? ` (${planned} planned left)` : ''}`.slice(0, 200);
  });
  const active = state?.activeBlock;
  const last = active && state!.sets.filter(({ record }) => record.block_id === active.id && record.status === 'completed').at(-1);
  return {
    unit,
    workoutName: state?.workout.name?.slice(0, 80) ?? null,
    activeExercise: active ? shortName(active.exercise_name).slice(0, 80) : null,
    exercises,
    lastSet: last ? setText(last.record) : null,
    awaiting: awaiting?.slice(0, 80) ?? null,
    recentWorkouts: recent,
  };
}

/** The question in the words workoutAnswer understands. */
export function questionText(action: UnderstoodAction) {
  const on = action.exercise ? ` on ${action.exercise}` : '';
  return action.question === 'workout_summary' ? 'what is my workout'
    : action.question === 'sets_left' ? 'how many sets left'
    : action.question === 'last_set' ? 'what was my last set'
      : `how many sets did i do${on}`;
}

/** One line per earlier workout, newest first, so Claude can answer "what did I do last time". */
export function recentWorkouts(events: readonly WorkoutEvent[], currentStreamId: string | undefined, now = Date.now(), count = 3) {
  const streams = [...new Set(events.map(event => event.stream_id))].filter(id => id !== currentStreamId);
  const workouts = streams.map(id => replay(events, id))
    .filter((state): state is Projection => !!state && !state.archived && state.sets.some(({ record }) => record.status === 'completed'))
    .sort((a, b) => Date.parse(b.workout.started_at) - Date.parse(a.workout.started_at))
    .slice(0, count);
  return workouts.map(state => {
    const days = Math.max(0, Math.round((now - Date.parse(state.workout.started_at)) / 86_400_000));
    const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    const order: string[] = [];
    const byExercise = new Map<string, { name: string; sets: string[] }>();
    for (const block of state.blocks) {
      if (!byExercise.has(block.exercise_id)) { byExercise.set(block.exercise_id, { name: shortName(block.exercise_name), sets: [] }); order.push(block.exercise_id); }
      for (const { record } of state.sets) {
        if (record.block_id === block.id && record.status === 'completed') byExercise.get(block.exercise_id)!.sets.push(setText(record));
      }
    }
    const parts = order.map(id => byExercise.get(id)!).filter(entry => entry.sets.length).map(entry => `${entry.name} ${entry.sets.join(', ')}`);
    return `${state.workout.name} (${when}): ${parts.join('; ')}`.slice(0, 600);
  });
}
