export type Unit = 'kg' | 'lb';
export type Exercise = {
  id: string;
  name: string;
  category: 'strength' | 'cardio' | 'mobility' | 'other';
  aliases: readonly string[];
};
export type Weight = { value: number; unit: Unit };
export type Metrics = { reps: number; weight?: Weight };
export type Intent =
  | { kind: 'start'; exercise?: Exercise }
  | { kind: 'log'; metrics: Metrics }
  | { kind: 'correct'; metrics: Partial<Metrics> }
  | { kind: 'same' }
  | { kind: 'undo'; target?: 'set' };
export type Word = { text: string; confidence: number | null };
export type Transcript = { text: string; words?: readonly Word[] };
export type Parsed = {
  intent: Intent;
  confidence: { reps?: number | null; weight?: number | null };
};
type AmbiguousExercise = { options: readonly Exercise[] };

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const unitNames: Record<string, Unit> = {
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
};

function tokens(text: string): string[] {
  return text.toLowerCase().match(/-?(?:\d*\.)?\d+|[a-z]+/g) ?? [];
}

function number(words: string[]): number | null {
  if (words.length === 1 && /^(?:\d*\.)?\d+$/.test(words[0])) {
    const value = Number(words[0]);
    return value <= Number.MAX_SAFE_INTEGER ? value : null;
  }
  const point = words.indexOf('point');
  if (point !== -1) {
    const integer = number(words.slice(0, point));
    const digits = words.slice(point + 1).map(word => small.indexOf(word));
    return integer !== null && digits.length && digits.every(digit => digit >= 0 && digit <= 9)
      ? integer + Number(`0.${digits.join('')}`) : null;
  }
  if (words.length === 1 && small.includes(words[0])) return small.indexOf(words[0]);
  if (words.length >= 1 && words.length <= 2 && tens.includes(words[0])) {
    const ones = words.length === 2 ? small.indexOf(words[1]) : 0;
    return ones >= 0 && ones <= 9 ? (tens.indexOf(words[0]) + 2) * 10 + ones : null;
  }
  if (words[1] === 'hundred' && small.indexOf(words[0]) > 0 && small.indexOf(words[0]) < 10) {
    const tail = words.slice(words[2] === 'and' ? 3 : 2);
    const remainder = tail.length ? number(tail) : words[2] === 'and' ? null : 0;
    return remainder !== null && remainder < 100 ? small.indexOf(words[0]) * 100 + remainder : null;
  }
  return null;
}

export function parseCommand(transcript: Transcript, catalogue: readonly Exercise[], defaultUnit: Unit = 'kg'): Parsed | null {
  const result = parseCommandResult(transcript, catalogue, defaultUnit);
  return result && 'intent' in result ? result : null;
}

const normalizeName = (name: string) => tokens(name).join(' ');

export function parseCommandResult(
  transcript: Transcript, catalogue: readonly Exercise[], defaultUnit: Unit = 'kg',
): Parsed | AmbiguousExercise | null {
  const words = tokens(transcript.text);
  const text = words.join(' ');
  if (text === 'undo') return { intent: { kind: 'undo' }, confidence: {} };
  if (text === 'undo set' || text === 'undo last set') return { intent: { kind: 'undo', target: 'set' }, confidence: {} };
  if (text === 'same again') return { intent: { kind: 'same' }, confidence: {} };
  if (text === 'start workout' || text === 'start a workout') return { intent: { kind: 'start' }, confidence: {} };
  if (words[0] === 'start') {
    const name = words.slice(words[1] === 'exercise' ? 2 : 1).join(' ');
    if (!name) return null;
    const exact = catalogue.find(exercise => normalizeName(exercise.name) === name);
    if (exact) return { intent: { kind: 'start', exercise: exact }, confidence: {} };
    const matches = new Map<string, Exercise>();
    for (const exercise of catalogue) {
      if (!exercise.aliases.some(alias => normalizeName(alias) === name)) continue;
      const label = normalizeName(exercise.name);
      if (!matches.has(label)) matches.set(label, exercise);
    }
    const options = [...matches.values()];
    if (options.length > 1) return { options };
    return options.length ? { intent: { kind: 'start', exercise: options[0] }, confidence: {} } : null;
  }
  if (!words.length) return null;
  const scored = transcript.words?.flatMap(word => tokens(word.text).map(text => ({ text, confidence: word.confidence }))) ?? [];
  const aligned = scored.map(word => word.text).join(' ') === text;
  const score = (start: number, end: number) => {
    if (!aligned) return null;
    const scores = scored.slice(start, end).map(word => word.confidence);
    return scores.length && scores.every((value): value is number => value !== null) ? Math.min(...scores) : null;
  };
  const correction = text.startsWith('that was ') || text.startsWith('correct ');
  const start = words[0] === 'that' && words[1] === 'was' ? 2 : correction || words[0] === 'log' ? 1 : 0;
  const end = words.length;
  const metrics: Partial<Metrics> = {};
  const confidence: Parsed['confidence'] = {};
  function reps(from: number, to: number) {
    if (['rep', 'reps', 'repetitions'].includes(words[to - 1])) to--;
    const value = number(words.slice(from, to));
    if (value === null || !Number.isSafeInteger(value) || value <= 0) return false;
    metrics.reps = value;
    confidence.reps = score(from, to);
    return true;
  }
  function weight(from: number, to: number, impliedUnit = false) {
    const unit = unitNames[words[to - 1]];
    if (unit) to--;
    const value = number(words.slice(from, to));
    if (value === null || (!unit && !impliedUnit)) return false;
    metrics.weight = { value, unit: unit ?? defaultUnit };
    confidence.weight = score(from, to);
    return true;
  }
  const forIndex = words.indexOf('for', start);
  const atIndex = words.indexOf('at', start);
  if (forIndex !== -1) {
    if (!weight(start, forIndex, true) || !reps(forIndex + 1, end)) return null;
  } else if (atIndex !== -1) {
    if (!reps(start, atIndex) || !weight(atIndex + 1, end, true)) return null;
  } else if (!weight(start, end) && !reps(start, end)) {
    return null;
  }
  if (correction) return { intent: { kind: 'correct', metrics }, confidence };
  return metrics.reps === undefined ? null : {
    intent: { kind: 'log', metrics: { ...metrics, reps: metrics.reps } }, confidence,
  };
}

export type Decision = 'reask' | 'confirm' | 'check_me' | 'beep';
export type ConfidenceConfig = {
  confirmAt: number; checkAt: number; beepAbove: number;
  kgIncrement: number; lbIncrement: number; weightJumpKg: number; repJump: number;
};
export const defaultConfidence: ConfidenceConfig = {
  confirmAt: 80, checkAt: 90, beepAbove: 95,
  kgIncrement: 2.5, lbIncrement: 5, weightJumpKg: 20, repJump: 5,
};

export function decide(parsed: Parsed, previous?: Metrics, config = defaultConfidence): Decision {
  const scores = Object.values(parsed.confidence);
  if (!scores.length) return 'confirm';
  const known = scores.filter((value): value is number => value !== null);
  const score = Math.min(...known);
  if (score < config.confirmAt) return 'reask';
  if (known.length !== scores.length) return 'confirm';
  const metrics = 'metrics' in parsed.intent ? parsed.intent.metrics : {};
  const kg = (weight: Weight) => weight.value * (weight.unit === 'lb' ? 0.45359237 : 1);
  if (metrics.weight) {
    const plates = metrics.weight.value / (metrics.weight.unit === 'kg' ? config.kgIncrement : config.lbIncrement);
    if (Math.abs(plates - Math.round(plates)) > 1e-6 ||
      (previous?.weight && Math.abs(kg(metrics.weight) - kg(previous.weight)) > config.weightJumpKg)) return 'confirm';
  }
  if (metrics.reps !== undefined && previous && Math.abs(metrics.reps - previous.reps) > config.repJump) return 'confirm';
  return score < config.checkAt ? 'confirm' : score <= config.beepAbove ? 'check_me' : 'beep';
}
