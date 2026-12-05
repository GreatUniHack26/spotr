import { normalizeSpokenNumbers, parseCommandResult, parseWeightQuantity,
  type Exercise, type Parsed, type Unit, type Weight } from '@spotr/domain';

/**
 * A set said with a piece missing ("bench 100 kilos", "8 reps" with no exercise started).
 * Spotr asks one short question per missing piece and logs the set once it's complete.
 */
export type Slot = 'exercise' | 'reps' | 'weight';
export type SetDraft = { exercise?: Exercise; reps?: number; weight?: Weight | null; asking: Slot; at: number };
export type SetContext = {
  /** The exercise in progress, if any. */
  active?: { exercise_id: string; category: Exercise['category'] };
  /** The active exercise's weight is already known: a working weight or the previous set's. */
  knownWeight: boolean;
};

export const slotQuestions: Record<Slot, string> = {
  exercise: 'Which exercise?', reps: 'How many reps?', weight: 'What weight?',
};
/** A draft is only answered shortly after its question. */
export const draftMs = 30_000;

const unitWord = /^(?:kg|kgs|kilo|kilos|kilogram|kilograms|lb|lbs|pound|pounds)$/;
const isNumber = (word: string | undefined) => /^\d+(?:\.\d+)?$/.test(word ?? '');
const filler = /^(?:log|logged|did|done|at|with|of|for|on|i|the|a|an|set|just|um|uh|and|that|was|it)$/;
const noWeight = /\b(?:body ?weight|no weight|no load|none|nothing)\b/;

export function exerciseNamed(name: string, catalogue: readonly Exercise[]) {
  const parsed = name.trim() && parseCommandResult({ text: `start ${name.trim()}` }, catalogue);
  return parsed && 'intent' in parsed && parsed.intent.kind === 'start' ? parsed.intent.exercise : undefined;
}

/** "100 kilos" or "bench press 100 kilos": a weight and maybe an exercise, but no reps. */
export function weightWithoutReps(text: string, catalogue: readonly Exercise[], unit: Unit) {
  const words = normalizeSpokenNumbers(text);
  const at = words.findIndex((word, index) => isNumber(word) && unitWord.test(words[index + 1] ?? ''));
  if (at < 0 || words.some((word, index) => index !== at && isNumber(word))) return null;
  const weight = parseWeightQuantity(`${words[at]} ${words[at + 1]}`, unit);
  if (!weight) return null;
  const name = words.filter((word, index) => index !== at && index !== at + 1 && !filler.test(word)).join(' ');
  const exercise = name ? exerciseNamed(name, catalogue) : undefined;
  return name && !exercise ? null : { weight, ...(exercise && { exercise }) };
}

/** The answer to a slot question, merged into the draft. Null if it doesn't answer it. */
export function fillDraft(draft: SetDraft, answer: string, catalogue: readonly Exercise[], unit: Unit): SetDraft | null {
  const words = normalizeSpokenNumbers(answer);
  const at = words.findIndex(isNumber);
  if (draft.asking === 'reps') {
    const reps = at >= 0 ? Number(words[at]) : NaN;
    return Number.isInteger(reps) && reps > 0 && reps <= 100 ? { ...draft, reps } : null;
  }
  if (draft.asking === 'weight') {
    if (at < 0) return noWeight.test(words.join(' ')) ? { ...draft, weight: null } : null;
    const weight = parseWeightQuantity(unitWord.test(words[at + 1] ?? '') ? `${words[at]} ${words[at + 1]}` : words[at], unit);
    return weight ? { ...draft, weight } : null;
  }
  const exercise = exerciseNamed(answer.replace(/^\s*(?:start|it'?s|it was|doing)\s+/i, '').replace(/[.!?]+$/, ''), catalogue);
  return exercise ? { ...draft, exercise } : null;
}

/** The next missing piece, or null when the set can be logged. */
export function nextSlot(draft: Omit<SetDraft, 'asking' | 'at'>, context: SetContext): Slot | null {
  const { active } = context;
  if (!draft.exercise && !active) return 'exercise';
  if (draft.reps === undefined) return 'reps';
  const onActive = !draft.exercise || draft.exercise.id === active?.exercise_id;
  const category = draft.exercise?.category ?? active?.category;
  if (draft.weight === undefined && category === 'strength' && !(onActive && context.knownWeight)) return 'weight';
  return null;
}

export function draftCommand(draft: SetDraft): Parsed {
  return { intent: { kind: 'log', ...(draft.exercise && { exercise: draft.exercise }),
    metrics: { reps: draft.reps!, ...(draft.weight && { weight: draft.weight }) } }, confidence: {} };
}
