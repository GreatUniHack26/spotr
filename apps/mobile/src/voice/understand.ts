import { metricsFor, type Projection } from '@spotr/domain';

/** What Claude returns for a spoken sentence (see apps/web/src/server/understand.ts). */
export type UnderstoodAction = {
  type: 'log' | 'start' | 'question' | 'finish' | 'undo' | 'none';
  exercise: string | null; reps: number | null; weight: number | null; unit: 'kg' | 'lb' | null;
  sets: number | null; question: 'sets_done' | 'sets_left' | 'last_set' | 'next_exercise' | null;
};
export type Understood = { actions: UnderstoodAction[] };

const shortName = (name: string) => name.replace(/\s+[-–—]\s+Medium Grip$/i, '');

function setText(record: Parameters<typeof metricsFor>[0]) {
  const { reps, weight } = metricsFor(record);
  return weight ? `${Number(weight.value.toFixed(2))}${weight.unit} x${reps}` : `x${reps}`;
}

/** The workout as Claude sees it: every exercise with its sets, the active one, the last set. */
export function workoutContext(state: Projection | null, unit: 'kg' | 'lb', awaiting: string | null) {
  const exercises = (state?.blocks ?? []).slice(-30).map(block => {
    const sets = state!.sets.filter(({ record }) => record.block_id === block.id);
    const done = sets.filter(({ record }) => record.status === 'completed').map(({ record }) => setText(record));
    const planned = sets.filter(({ record }) => record.status === 'planned').length;
    return `${shortName(block.exercise_name)}: ${done.length ? done.join(', ') : 'no sets yet'}${planned ? ` (${planned} planned left)` : ''}`.slice(0, 200);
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
  };
}

/** The question in the words workoutAnswer understands. */
export function questionText(action: UnderstoodAction) {
  const on = action.exercise ? ` on ${action.exercise}` : '';
  return action.question === 'sets_left' ? 'how many sets left'
    : action.question === 'last_set' ? 'what was my last set'
      : `how many sets did i do${on}`;
}
