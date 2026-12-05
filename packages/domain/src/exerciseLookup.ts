import { defaultExerciseCatalogue } from './exercises.ts';
import type { Exercise } from './voice.ts';

export function exerciseNameKey(name: string) {
  return name.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? '';
}

export function exerciseNameMatches(name: string, catalogue: readonly Exercise[] = defaultExerciseCatalogue) {
  const key = exerciseNameKey(name);
  if (!key) return [];
  const seen = new Set<string>();
  return catalogue.filter(exercise => {
    const label = exerciseNameKey(exercise.name);
    if (seen.has(label) || (label !== key && !exercise.aliases.some(alias => exerciseNameKey(alias) === key))) return false;
    seen.add(label);
    return true;
  });
}

export function searchExercises(query: string, catalogue: readonly Exercise[]) {
  const key = exerciseNameKey(query);
  if (!key) return catalogue;
  const exact = new Set(exerciseNameMatches(query, catalogue).map(exercise => exercise.id));
  const terms = key.split(' ');
  const results = catalogue.filter(exercise => [exercise.name, ...exercise.aliases].some(name => {
    const label = exerciseNameKey(name);
    return terms.every(term => label.includes(term));
  }));
  return [...results.filter(exercise => exact.has(exercise.id)), ...results.filter(exercise => !exact.has(exercise.id))];
}

const numberWord = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)';
const quantity = String.raw`(?:\d+(?:[.,]\d+)?|${numberWord}(?:[ -](?:and[ -])?${numberWord})*)`;
const reps = String.raw`${quantity}\s+rep(?:s|etitions?)?\b`;
const weight = String.raw`${quantity}\s*(?:kg|kgs|kilos?|kilograms?|lb|lbs|pounds?)\b`;
const patterns = [
  new RegExp(String.raw`^${reps}\s+(?:of|on|for)\s+(.+?)(?:\s+(?:at|with)\s+${weight})?$`, 'i'),
  new RegExp(String.raw`^${weight}\s+for\s+${reps}\s+(?:of|on|for)\s+(.+)$`, 'i'),
  new RegExp(String.raw`^(.+?)(?:\s+(?:at|with))?\s+${weight}\s+(?:for\s+)?${reps}$`, 'i'),
  new RegExp(String.raw`^(.+?)\s+(?:for\s+)?${reps}(?:\s+(?:at|with)\s+${weight})?$`, 'i'),
];
const embeddedMetrics = new RegExp(String.raw`${reps}|${weight}`, 'i');

export function extractLoggedExerciseName(utterance: string): string | undefined {
  const text = utterance.trim().replace(/[.!]+$/, '');
  if (/[?!;]/.test(text) || /\b(?:cancel|undo|actually|instead|don['’]t|do not|not|never|next|tomorrow|then|or|sets?|rpe|rir)\b/i.test(text)) return;
  const lead = /^(?:please\s+)?(?:(?:can|could) you\s+)?(?:log|record|(?:i|we)\s+(?:did|performed|completed))\s+/i;
  if (!lead.test(text)) return;
  const body = text.replace(lead, '').replace(/\s+please$/i, '');
  const name = patterns.map(pattern => pattern.exec(body)?.[1]).find(Boolean)?.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 100 || /[,.:]/.test(name) || !/\p{L}/u.test(name) ||
    /\b(?:reps?|repetitions?|at|with|for|of|on)\s*$/i.test(name) || embeddedMetrics.test(name)) return;
  return name;
}

/** Resolve only a clearly delimited exercise from a set report, not an arbitrary phrase. */
export function resolveLoggedExercise(
  utterance: string, custom: readonly Exercise[] = [], catalogue: readonly Exercise[] = defaultExerciseCatalogue,
): { kind: 'known'; exercise: Exercise } | { kind: 'unknown'; name: string } |
  { kind: 'ambiguous'; options: readonly Exercise[] } | null {
  const name = extractLoggedExerciseName(utterance);
  if (!name) return null;
  const qualified = /^(.+?)\s+(?:on|with)\s+(?:(?:a|the)\s+)?(smith machine|barbell|dumbbells?|kettlebells?|cable(?: machine)?|machine)$/i.exec(name);
  if (qualified) {
    const technique = exerciseNameMatches(`${qualified[2]} ${qualified[1]}`, catalogue);
    if (technique.length === 1) return { kind: 'known', exercise: technique[0] };
  }
  const options = exerciseNameMatches(name, [...catalogue, ...custom]);
  if (options.length > 1) return { kind: 'ambiguous', options };
  return options.length ? { kind: 'known', exercise: options[0] } : { kind: 'unknown', name };
}
