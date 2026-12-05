import type { Exercise } from '@spotr/domain';
import { normalizeWakePhrase } from './wake.ts';

const maxTerms = 100;
const maxCharacters = 1000;
const workoutTerms = [
  'reps', 'kilos', 'pounds', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'point',
];

export function realtimeKeyterms(phrase: string, exercises: readonly Exercise[], activeExerciseId?: string) {
  const wakePhrase = normalizeWakePhrase(phrase);
  const wakeWord = wakePhrase.split(' ').at(-1)!;
  const active = exercises.find(exercise => exercise.id === activeExerciseId);
  const candidates = [wakePhrase, wakeWord];
  if (active) candidates.push(active.name, ...active.aliases);
  candidates.push(...workoutTerms);
  for (const exercise of exercises) {
    if (exercise.aliases.length) candidates.push(...exercise.aliases, exercise.name);
  }
  candidates.push(...exercises.map(exercise => exercise.name));
  const terms = new Map<string, string>();
  let characters = 0;
  for (const candidate of candidates) {
    const term = candidate.trim();
    const key = term.toLowerCase();
    if (!term || terms.has(key) || term.length > 50 || term.split(/\s+/).length > 5 ||
      /[<>{}\[\]\\]/.test(term) || characters + term.length > maxCharacters) continue;
    terms.set(key, term);
    characters += term.length;
    if (terms.size === maxTerms) break;
  }
  return [...terms.values()];
}
