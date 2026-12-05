export type Unit = 'kg' | 'lb';
export type Exercise = {
  id: string;
  name: string;
  category: 'strength' | 'cardio' | 'mobility' | 'other';
  aliases: readonly string[];
  repBased?: boolean;
};
export type Weight = { value: number; unit: Unit };
export type Metrics = { reps: number; weight?: Weight };
export type Intent =
  | { kind: 'start'; exercise?: Exercise }
  | { kind: 'log'; metrics: Metrics; exercise?: Exercise }
  | { kind: 'correct'; metrics: Partial<Metrics> }
  | { kind: 'same' }
  | { kind: 'undo'; target?: 'set' };
export type Word = { text: string; confidence: number | null };
export type Transcript = { text: string; words?: readonly Word[] };
export type Parsed = {
  intent: Intent;
  confidence: { reps?: number | null; weight?: number | null };
  inferredCorrection?: true;
  exerciseNeedsConfirmation?: true;
};
type AmbiguousExercise = { options: readonly Exercise[] };

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const unitNames: Record<string, Unit> = {
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
};

function tokens(text: string): string[] {
  return text.toLowerCase().match(/(?:[-−]\s*)?(?:\d*\.)?\d+|[a-z]+|%/g)
    ?.map(word => word.replace(/^[-−]\s*/, '-')) ?? [];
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

export function parseWeightQuantity(text: string, defaultUnit: Unit): Weight | undefined {
  const input = text.trim().replace(/([a-z])-(?=[a-z])/gi, '$1 ');
  if (!/^(?:\d*\.?\d+\s*[a-z]*|[a-z]+(?:\s+[a-z]+)*)$/i.test(input)) return undefined;
  const words = tokens(input);
  const last = words.at(-1) ?? '';
  const unit = Object.hasOwn(unitNames, last) ? unitNames[last] : undefined;
  const value = number(unit ? words.slice(0, -1) : words);
  return value !== null && value > 0 ? { value, unit: unit ?? defaultUnit } : undefined;
}

export function parseCommand(
  transcript: Transcript, catalogue: readonly Exercise[], defaultUnit: Unit = 'kg', previous?: Metrics,
): Parsed | null {
  const result = parseCommandResult(transcript, catalogue, defaultUnit, previous);
  return result && 'intent' in result ? result : null;
}

const normalizeName = (name: string) => tokens(name).join(' ');
const normalizeRequest = (text: string) => text
  .replace(/^(?:(?:okay|ok|well|um|uh|so|please|alright|can you|could you|let s|i want to) )+/, '')
  .replace(/ (?:please|thanks|thank you|now)$/, '');
const numberedSetBefore = /\bset(?: (?:number|no))?(?: (?:about|around))?$/;
const ordinalSet = /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\d+ (?:st|nd|rd|th)) set\b/;
const metadataBefore = /\b(?:round(?: (?:number|no))? |(?:rpe|r p e|rir|r i r|rest(?:ed|ing)?(?: time)?|tempo) (?:of |for )?)(?:about |around )?$/;
const performedSetCount = /\b(?:did|finished|completed|performed|logged)(?: (?:the|my|our|last|final|remaining))*$/;
const metadataAfter = /^(?:percent(?:age)?|per cent|seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/;
const exerciseQualifier = /^(?:incline[ds]?|decline[ds]?|flat|seated|standing|lying|kneeling|assisted|weighted|bodyweight|barbells?|dumbbells?|kettlebells?|cables?|machine|smith|wide|narrow|neutral|close|reverse|grip|unilateral|single|alternating|arms?|legs?)$/;

function findLogExercises(words: readonly string[], catalogue: readonly Exercise[]) {
  const matches: { exercise: Exercise; from: number; to: number; exact: boolean }[] = [];
  for (const exercise of catalogue) {
    for (const [index, name] of [exercise.name, ...exercise.aliases].entries()) {
      const phrase = tokens(name);
      if (!phrase.length) continue;
      for (let from = 0; from <= words.length - phrase.length; from++) {
        if (phrase.every((word, offset) => word === words[from + offset])) {
          matches.push({ exercise, from, to: from + phrase.length, exact: index === 0 });
        }
      }
    }
  }
  const covered = new Set<number>();
  const options = new Map<string, Exercise>();
  matches.sort((a, b) => (b.to - b.from) - (a.to - a.from) || Number(b.exact) - Number(a.exact));
  for (const match of matches) {
    if (covered.has(match.from) || covered.has(match.to - 1)) continue;
    for (let i = match.from; i < match.to; i++) covered.add(i);
    const choices = match.exact ? [match] : matches.filter(other => other.from === match.from && other.to === match.to);
    for (const { exercise } of choices) {
      const key = normalizeName(exercise.name);
      if (!options.has(key)) options.set(key, exercise);
    }
  }
  return { covered, options: [...options.values()] };
}

function inferCorrection(value: number, previous: Metrics | undefined): 'reps' | 'weight' | null {
  if (value <= 0) return null;
  const nearReps = Number.isSafeInteger(value) && previous !== undefined &&
    Math.abs(value - previous.reps) <= defaultConfidence.repJump;
  const plausibleWeight = value > 30 || !!previous?.weight &&
    Math.abs(value - previous.weight.value) <= previous.weight.value * 0.25;
  return nearReps === plausibleWeight ? null : nearReps ? 'reps' : 'weight';
}

export function parseCommandResult(
  transcript: Transcript, catalogue: readonly Exercise[], defaultUnit: Unit = 'kg', previous?: Metrics,
): Parsed | AmbiguousExercise | null {
  const words = tokens(transcript.text);
  const text = words.join(' ');
  const request = normalizeRequest(text);
  const logClauses = transcript.text.split(/[.!?;,]\s+/);
  const logClause = logClauses.find(clause => /^log\b/.test(normalizeRequest(tokens(clause).join(' '))));
  if (logClause && logClauses.some(clause => clause !== logClause &&
    /\b(?:is|are)\s+(?:busy|taken|occupied|in use|unavailable|not (?:free|available|open))\b/i.test(clause))) {
    const scored = transcript.words?.flatMap(word => tokens(word.text).map(text => ({ text, confidence: word.confidence })));
    const from = tokens(transcript.text.slice(0, transcript.text.indexOf(logClause))).length;
    const logWords = scored?.map(word => word.text).join(' ') === text
      ? scored?.slice(from, from + tokens(logClause).length) : undefined;
    return parseCommandResult({ text: logClause, words: logWords }, catalogue, defaultUnit, previous);
  }
  if (/\b(?:don t|do not|didn t|not|never)\b/.test(request)) return null;
  if (request === 'undo' || request === 'scratch that') return { intent: { kind: 'undo' }, confidence: {} };
  if (/^undo (?:last )?set$/.test(request)) return { intent: { kind: 'undo', target: 'set' }, confidence: {} };
  if (/^(?:undo|scratch|take that back|remove|delete)\b/.test(request)) return null;
  if (/^(?:(?:do|log|repeat) (?:the )?)?same(?: set)? again$|^repeat (?:that|the last set)$/.test(request)) {
    return { intent: { kind: 'same' }, confidence: {} };
  }
  const startMatch = /^(?:start|begin|switch to|move on to|moving on to) (?:exercise )?(.+)$/.exec(request);
  if (startMatch) {
    const name = startMatch[1];
    if (/^(?:(?:a|the|my) )?workout$/.test(name)) return { intent: { kind: 'start' }, confidence: {} };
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
  const correction = /^(?:actually |no )|^(?:correct|change|make|update|that was)\b/.test(request);
  if (correction && ordinalSet.test(request)) return null;
  if (!correction) {
    const question = /\?\s*$/.test(transcript.text) ||
      transcript.text.split(/[.!?;]\s+/).some(clause =>
        /^(?:what|which|how|where|when|why|(?:can|could|should|may|would) (?:i|we))\b/.test(normalizeRequest(tokens(clause).join(' '))));
    const alternative = /\b(?:what else|alternatives? to|substitutes? for|replacement for)\b/.test(request);
    if (!logClause && (question || alternative)) return null;
  }
  const named = correction ? undefined : findLogExercises(words, catalogue);
  const permitsBareCount = named?.options.every(exercise => exercise.repBased !== false) ?? true;
  const bareCount = named?.covered.size
    ? normalizeRequest(words.filter((_, i) => !named.covered.has(i)).join(' ')).replace(/^(?:log )?(?:for )?/, '')
    : request.replace(/^log /, '');
  const metrics: Partial<Metrics> = {};
  const confidence: Parsed['confidence'] = {};
  const repsWords = new Set(['rep', 'reps', 'repetitions']);
  const quantities: { from: number; to: number; value: number; unit?: Unit; reps: boolean }[] = [];
  let ignoredMetadata = false;
  for (let from = 0; from < words.length; from++) {
    if (named?.covered.has(from)) continue;
    if (!/^-?\d|^-?\.\d/.test(words[from]) && !small.includes(words[from]) && !tens.includes(words[from])) continue;
    const before = words.slice(0, from).join(' ');
    if (words[from].startsWith('-') || /\b(?:minus|negative)(?: (?:about|around|roughly))?$/.test(before)) return null;
    let candidate: { to: number; value: number } | undefined;
    for (let to = from + 1; to <= Math.min(words.length, from + 8); to++) {
      if (named?.covered.has(to - 1)) break;
      const value = number(words.slice(from, to));
      if (value !== null) candidate = { to, value };
    }
    if (!candidate) return null;
    const { to, value } = candidate;
    const unit = Object.hasOwn(unitNames, words[to]) ? unitNames[words[to]] : undefined;
    const setNumber = !unit && numberedSetBefore.test(before);
    const remainingSets = /^sets?$/.test(words[to]) && /^(?:left|remaining)$/.test(words[to + 1]);
    if (correction && setNumber) return null;
    if (words[to] === 'sets' && (!remainingSets || performedSetCount.test(before))) return null;
    if (words[to] === '%' || metadataAfter.test(words.slice(to, to + 2).join(' ')) ||
      (to + 1 === words.length && /^(?:rpe|rir)$/.test(words[to])) ||
      remainingSets || setNumber || metadataBefore.test(before + ' ')) {
      ignoredMetadata = true;
    } else {
      const repLabel = words[from - 1] === 'to' ? words[from - 2] : words[from - 1];
      const leadingRepLabel = correction && !quantities.length && repsWords.has(repLabel);
      if (unit && leadingRepLabel) return null;
      quantities.push({ from, to, value, unit, reps: leadingRepLabel || repsWords.has(words[to]) });
    }
    from = to - 1;
  }
  if (!quantities.length || quantities.length > 2) return null;
  let [first, second] = quantities;
  if (second) {
    const between = words.slice(first.to, second.from)
      .filter((_, offset) => !named?.covered.has(first.to + offset)).join(' ');
    const weightConnector = /^for(?: (?:about|around|roughly|a solid|a good))?$/.test(between);
    const repsConnector = /^(?:(?:rep|reps|repetitions) )?(?:at|with)(?: (?:about|around|roughly|a weight of))?$/.test(between);
    const weightFirst = Boolean(first.unit || weightConnector);
    const repsFirst = Boolean(second.unit || repsConnector);
    if (weightFirst === repsFirst) return null;
    if (repsFirst) [first, second] = [second, first];
    if (first.reps || second.unit || !Number.isSafeInteger(second.value) || second.value <= 0) return null;
    metrics.weight = { value: first.value, unit: first.unit ?? defaultUnit };
    confidence.weight = score(first.from, first.to);
    metrics.reps = second.value;
    confidence.reps = score(second.from, second.to);
  } else if (first.unit && correction) {
    metrics.weight = { value: first.value, unit: first.unit };
    confidence.weight = score(first.from, first.to);
  } else if (correction && !first.reps && !ignoredMetadata) {
    const field = inferCorrection(first.value, previous);
    if (!field) return null;
    if (field === 'reps') metrics.reps = first.value;
    else metrics.weight = { value: first.value, unit: previous?.weight?.unit ?? defaultUnit };
    confidence[field] = score(first.from, first.to);
    return { intent: { kind: 'correct', metrics }, confidence, inferredCorrection: true };
  } else if (Number.isSafeInteger(first.value) && first.value > 0 &&
    !first.unit && (first.reps || (permitsBareCount && bareCount === words.slice(first.from, first.to).join(' ')))) {
    metrics.reps = first.value;
    confidence.reps = score(first.from, first.to);
  } else return null;
  if (correction) return { intent: { kind: 'correct', metrics }, confidence };
  if (named && named.options.length > 1) return { options: named.options };
  const exercise = named?.options[0];
  const exerciseNeedsConfirmation = named && words.some((word, i) => exerciseQualifier.test(word) &&
    !named.covered.has(i) && (named.covered.has(i + 1) || named.covered.has(i - 1) ||
      (words[i - 1] === 'with' && named.covered.has(i - 2))));
  return metrics.reps === undefined ? null : {
    intent: { kind: 'log', metrics: { ...metrics, reps: metrics.reps }, ...(exercise && { exercise }) }, confidence,
    ...(exerciseNeedsConfirmation && { exerciseNeedsConfirmation: true }),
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
  if (parsed.inferredCorrection || parsed.exerciseNeedsConfirmation || known.length !== scores.length) return 'confirm';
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
