import { metricsFor, type Exercise, type Projection } from '@spotr/domain';
import { exerciseNamed } from './missingSet.ts';

const numberWords = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n: number) => numberWords[n] ?? String(n);
const plural = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;

/**
 * Short spoken answers to questions about the workout in progress:
 * "how many sets did I do on bench press", "how many sets left", "what was my last set".
 * Null when the text isn't one of these questions.
 */
export function workoutAnswer(raw: string, state: Projection | null, catalogue: readonly Exercise[]) {
  const answer = answerText(raw, state, catalogue);
  return answer && answer[0].toUpperCase() + answer.slice(1);
}

function answerText(raw: string, state: Projection | null, catalogue: readonly Exercise[]) {
  const text = raw.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!state) return /^how many|^what (?:was|is|did)/.test(text) ? 'No workout running.' : null;
  const named = /\b(?:on|of|for) (?:the )?([a-z ]+?)(?: so far| till now| until now| today| now)?$/.exec(text)?.[1]
    ?? /^how many ([a-z ]+?) sets\b/.exec(text)?.[1];
  const exercise = named ? exerciseNamed(named, catalogue) : undefined;
  const block = exercise
    ? state.blocks.find(candidate => candidate.exercise_id === exercise.id)
    : state.activeBlock;
  // Every visit to the exercise in this workout counts ("back to pull-ups" is a new visit).
  const visits = new Set(block ? state.blocks.filter(candidate => candidate.exercise_id === block.exercise_id).map(candidate => candidate.id) : []);
  const sets = state.sets.filter(({ record }) => visits.has(record.block_id));
  const done = sets.filter(({ record }) => record.status === 'completed');
  const name = block?.exercise_name.replace(/\s+[-–—]\s+Medium Grip$/i, '') ?? exercise?.name;

  if (/^how many (?:[a-z ]+ )?sets? (?:are |do i have )?(?:left|remaining|to go)\b/.test(text)) {
    if (!block) return 'No exercise started.';
    const left = sets.filter(({ record }) => record.status === 'planned').length;
    return left ? `${plural(left, 'set')} left.` : `No sets left on ${name}.`;
  }
  if (/^how many (?:[a-z ]+ )?sets?\b/.test(text) || /^how many (?:have|did) i\b/.test(text)) {
    if (!block) return name ? `No ${name} sets yet.` : 'No exercise started.';
    return `${plural(done.length, 'set')} of ${name}.`;
  }
  if (/^(?:what(?:s| is| have i done| did i do)? (?:my )?(?:workout|session)|what have i done|summary|how(?:s| is) (?:my )?workout)\b/.test(text)) {
    return workoutSummary(state);
  }
  if (/^what (?:was|is) (?:my )?last set\b|^what did i (?:just )?(?:do|lift)\b/.test(text)) {
    const last = done.at(-1);
    if (!last) return 'No sets logged yet.';
    const { reps, weight } = metricsFor(last.record);
    return `${weight ? `${Number(weight.value.toFixed(2))} ${weight.unit === 'lb' ? 'pounds' : 'kilos'} for ` : ''}${reps}.`;
  }
  return null;
}

/** "Pull-up: 2 sets. T-Bar Row: 1 set." Every exercise in the workout, visits combined. */
export function workoutSummary(state: Projection) {
  const byExercise = new Map<string, { name: string; done: number }>();
  for (const block of state.blocks) {
    const entry = byExercise.get(block.exercise_id) ?? { name: block.exercise_name.replace(/\s+[-–—]\s+Medium Grip$/i, ''), done: 0 };
    entry.done += state.sets.filter(({ record }) => record.block_id === block.id && record.status === 'completed').length;
    byExercise.set(block.exercise_id, entry);
  }
  const parts = [...byExercise.values()].filter(entry => entry.done).map(entry => `${entry.name}: ${plural(entry.done, 'set')}`);
  return parts.length ? `${parts.join('. ')}.` : 'No sets logged yet.';
}
