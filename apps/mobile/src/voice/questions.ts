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
  const sets = block ? state.sets.filter(({ record }) => record.block_id === block.id) : [];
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
  if (/^what (?:was|is) (?:my )?last set\b|^what did i (?:just )?(?:do|lift)\b/.test(text)) {
    const last = done.at(-1);
    if (!last) return 'No sets logged yet.';
    const { reps, weight } = metricsFor(last.record);
    return `${weight ? `${Number(weight.value.toFixed(2))} ${weight.unit === 'lb' ? 'pounds' : 'kilos'} for ` : ''}${reps}.`;
  }
  return null;
}
