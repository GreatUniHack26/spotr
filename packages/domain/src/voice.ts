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
export type Transcript = {
  text: string; words?: readonly Word[]; confidenceSource?: 'elevenlabs'; recognition?: 'on_device';
};
export type Parsed = {
  intent: Intent;
  confidence: { reps?: number | null; weight?: number | null; command?: number };
  weightUnitConfidence?: number | null;
  exerciseQualifierConfidence?: number | null;
  partialConfidence?: true;
  inferredCorrection?: true;
  exerciseNeedsConfirmation?: true;
  speechRepair?: true;
};
type AmbiguousExercise = { options: readonly Exercise[] };
type OneSetRequired = { multipleSets: true };

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const unitNames: Record<string, Unit> = {
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
};

function tokens(text: string): string[] {
  return text.toLowerCase().match(/(?:[-−]\s*)?(?:\d*\.)?\d+|[a-z]+|[%×]/g)
    ?.map(word => word === '×' ? 'x' : word.replace(/^[-−]\s*/, '-')) ?? [];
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

function readNumber(words: readonly string[], from: number, covered?: ReadonlySet<number>) {
  let candidate: { to: number; value: number } | undefined;
  for (let to = from + 1; to <= Math.min(words.length, from + 8); to++) {
    if (covered?.has(to - 1)) break;
    const value = number(words.slice(from, to));
    if (value !== null) candidate = { to, value };
  }
  return candidate;
}

function startsNumber(word: string | undefined) {
  return word !== undefined && (/^-?(?:\d|\.\d)/.test(word) || small.includes(word) || tens.includes(word));
}

function repairSpeech(words: string[]) {
  const labels = words.map((word, i) => {
    if (!startsNumber(words[i - 1])) return word;
    if (/^keylows?$/.test(word)) return 'kilos';
    if (word === 'wraps' && (!words[i + 1] || /^(?:at|with|on|please)$/.test(words[i + 1]))) return 'reps';
    return word;
  });
  return labels.map((word, i) => {
    if (word === 'four' && Object.hasOwn(unitNames, labels[i - 1]) && startsNumber(labels[i + 1])) return 'for';
    if (word === 'for' && /^(?:log|record|did|for|at|with|was)$/.test(labels[i - 1]) &&
      (Object.hasOwn(unitNames, labels[i + 1]) || /^(?:rep|reps)$/.test(labels[i + 1]))) return 'four';
    return word;
  });
}

export function parseCommand(
  transcript: Transcript, catalogue: readonly Exercise[], defaultUnit: Unit = 'kg', previous?: Metrics,
): Parsed | null {
  const result = parseCommandResult(transcript, catalogue, defaultUnit, previous);
  return result && 'intent' in result ? result : null;
}

const normalizeName = (name: string) => tokens(name).join(' ');
const unorderedName = (name: string) => tokens(name).sort().join(' ');
const withoutDefaultGrip = (name: string) => name.replace(/\s+[-–—]\s+Medium Grip$/i, '');
function exerciseAliases(exercise: Exercise): readonly string[] {
  const baseName = withoutDefaultGrip(exercise.name);
  return baseName === exercise.name ? exercise.aliases : [...exercise.aliases, baseName];
}

const normalizeRequest = (text: string) => text
  .replace(/^(?:(?:okay|ok|well|um|uh|so|please|alright|can you|could you|let s|i want to) )+/, '')
  .replace(/ (?:please|thanks|thank you|now)$/, '');
const warmupWords = '(?:warm[-\\s]?ups?|warming\\s+up)';
const warmupMention = new RegExp(`\\b${warmupWords}\\b`, 'gi');
const warmupPreface = new RegExp(`^\\s*after\\s+(?:(?:my|the|a)\\s+)?${warmupWords}\\b(?:\\s*[,;:]\\s*|\\s+(?=(?:i|we|log|record|actually|no|correct|change|make|update|that was)\\b))`, 'i');
const warmupAside = new RegExp(`\\bafter (?:(?:my|the|a|i) )?${warmupWords}$`, 'i');
const correctionMarker = /^(?:actually |no )|^(?:correct|change|make|update|that was)\b/;
const correctionFillers = /^(?:(?:no|sorry|oops|wait) )+(?=(?:actually|no|correct|change|make|update|that was)\b)/;
const numberedSetBefore = /\bset(?: (?:number|no))?(?: (?:about|around))?$/;
const ordinalSet = /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\d+ (?:st|nd|rd|th)) set\b/;
const metadataBefore = /\b(?:round(?: (?:number|no))? |(?:rpe|r p e|rir|r i r|rest(?:ed|ing)?(?: time)?|tempo) (?:of |for )?)(?:about |around )?$/;
const metadataAfter = /^(?:percent(?:age)?|per cent|seconds?|secs?|minutes?|mins?|hours?|hrs?|sets)\b/;
const exerciseQualifier = /^(?:incline[ds]?|decline[ds]?|flat|seated|standing|lying|kneeling|assisted|weighted|bodyweight|barbells?|dumbbells?|kettlebells?|cables?|machine|smith|wide|narrow|neutral|close|reverse|grip|unilateral|single|alternating|arms?|legs?)$/;
const gripVariant = /\b(?:medium|close|wide|narrow|neutral|reverse|pronated|supinated|mixed|hammer|clean|overhand|underhand) grip\b/;

function findLogExercises(words: readonly string[], catalogue: readonly Exercise[]) {
  const matches: { exercise: Exercise; from: number; to: number; exact: boolean }[] = [];
  for (const exercise of catalogue) {
    for (const [index, name] of [exercise.name, ...exerciseAliases(exercise)].entries()) {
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
  const grips = words.flatMap((word, i) => {
    const phrase = `${words[i - 1]} ${word}`;
    return word === 'grip' && gripVariant.test(phrase) ? [{ phrase, i }] : [];
  });
  const statedGrips = new Set(grips.map(({ phrase }) => phrase));
  const conflictingGrips = statedGrips.size > 1;
  if (options.size === 1 && statedGrips.size === 1 && grips.some(({ i }) => !covered.has(i) || !covered.has(i - 1))) {
    const [baseName] = options.keys();
    const [grip] = statedGrips;
    const base = unorderedName(baseName.replace(gripVariant, ''));
    const variants = catalogue.filter(exercise => {
      const label = normalizeName(exercise.name);
      return label.match(gripVariant)?.[0] === grip && unorderedName(label.replace(gripVariant, '')) === base;
    });
    if (variants.length) {
      options.clear();
      for (const variant of variants) {
        const label = normalizeName(variant.name);
        if (!options.has(label)) options.set(label, variant);
      }
      for (const { i } of grips) { covered.add(i - 1); covered.add(i); }
    }
  }
  return { covered, options: [...options.values()], conflictingGrips };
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
): Parsed | AmbiguousExercise | OneSetRequired | null {
  const original = tokens(transcript.text);
  const words = transcript.recognition || transcript.confidenceSource ? repairSpeech(original) : original;
  const request = normalizeRequest(words.join(' '));
  if (/\b(?:don t|dont|do not|didn t|didnt|not|never|cancel)\b/.test(request)) return null;
  const scored = transcript.words?.flatMap(word => tokens(word.text).map(text => ({ text, confidence: word.confidence }))) ?? [];
  const aligned = scored.map(word => word.text).join(' ') === original.join(' ');
  const coverage: Pick<Parsed, 'partialConfidence' | 'speechRepair'> = {};
  if (words.some((word, i) => word !== original[i])) coverage.speechRepair = true;
  const score = (start: number, end: number) => {
    if (!aligned) return null;
    const scores = scored.slice(start, end).map(word => word.confidence);
    const known = scores.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (!known.length) return null;
    if (known.length !== scores.length) {
      if (transcript.recognition !== 'on_device') return null;
      coverage.partialConfidence = true;
    }
    return Math.min(...known);
  };
  const action = (intent: Intent): Parsed => {
    const command = score(0, words.length);
    return { intent, confidence: command === null ? {} : { command }, ...coverage };
  };
  const warmups = [...transcript.text.matchAll(warmupMention)];
  const mentionsWarmup = warmups.length > 0;
  const preface = warmupPreface.exec(transcript.text)?.[0];
  const unclear: OneSetRequired | null = mentionsWarmup ? { multipleSets: true } : null;
  if (mentionsWarmup && (warmups.length !== 1 || (!preface && !warmupAside.test(request)))) return unclear;
  const command = preface ? normalizeRequest(words.slice(tokens(preface).length).join(' ')) : request;
  const correctionCommand = command.replace(correctionFillers, '');
  if (/ \bactually\b/.test(correctionCommand)) return { multipleSets: true };
  for (let from = 0; from < words.length; from++) {
    if (!startsNumber(words[from])) continue;
    const count = readNumber(words, from);
    if (!count) continue;
    const { to, value } = count;
    const afterCount = words.slice(to, to + 3).join(' ');
    if ((value > 1 && words[to] === 'sets') ||
      (mentionsWarmup && /^(?:(?:warm ?ups?|working) )?sets?\b/.test(afterCount))) return { multipleSets: true };
    const multiplier = words[to] === 'x' ? readNumber(words, to + 1) : undefined;
    if (multiplier && !Object.hasOwn(unitNames, words[multiplier.to])) return { multipleSets: true };
    from = to - 1;
  }
  if (request === 'undo' || request === 'scratch that') return action({ kind: 'undo' });
  if (/^undo (?:last )?set$/.test(request)) return action({ kind: 'undo', target: 'set' });
  if (/^(?:undo|scratch|take that back|remove|delete)\b/.test(request)) return null;
  if (/^(?:(?:do|log|repeat) (?:the )?)?same(?: set)? again$|^repeat (?:that|the last set)$/.test(request)) {
    return action({ kind: 'same' });
  }
  const startMatch = /^(?:start|begin|switch to|move on to|moving on to) (?:exercise )?(.+)$/.exec(request);
  if (startMatch) {
    if (mentionsWarmup) return unclear;
    const name = startMatch[1];
    if (/^(?:(?:a|the|my) )?workout$/.test(name)) return { intent: { kind: 'start' }, confidence: {} };
    if (!name) return null;
    const exact = catalogue.find(exercise => normalizeName(exercise.name) === name);
    if (exact) return { intent: { kind: 'start', exercise: exact }, confidence: {} };
    function collectMatches(matchesName: (exercise: Exercise) => boolean) {
      const matches = new Map<string, Exercise>();
      for (const exercise of catalogue) {
        if (!matchesName(exercise)) continue;
        const label = normalizeName(exercise.name);
        if (!matches.has(label)) matches.set(label, exercise);
      }
      return [...matches.values()];
    }
    let options = collectMatches(exercise => exerciseAliases(exercise).some(alias => normalizeName(alias) === name));
    if (!options.length) {
      const key = unorderedName(name);
      options = collectMatches(exercise =>
        unorderedName(exercise.name) === key || unorderedName(withoutDefaultGrip(exercise.name)) === key);
    }
    if (options.length > 1) return { options };
    return options.length ? { intent: { kind: 'start', exercise: options[0] }, confidence: {} } : null;
  }
  if (!words.length) return null;
  const correction = correctionMarker.test(correctionCommand);
  if (correction && ordinalSet.test(request)) return unclear;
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
    if (!startsNumber(words[from])) continue;
    const before = words.slice(0, from).join(' ');
    if (words[from].startsWith('-') || /\b(?:minus|negative)(?: (?:about|around|roughly))?$/.test(before)) return unclear;
    const candidate = readNumber(words, from, named?.covered);
    if (!candidate) return unclear;
    const { to, value } = candidate;
    const unit = Object.hasOwn(unitNames, words[to]) ? unitNames[words[to]] : undefined;
    const setNumber = !unit && numberedSetBefore.test(before);
    if (setNumber && (correction || mentionsWarmup)) return unclear;
    if (words[to] === '%' || metadataAfter.test(words.slice(to, to + 2).join(' ')) ||
      (to + 1 === words.length && /^(?:rpe|rir)$/.test(words[to])) ||
      setNumber || metadataBefore.test(before + ' ')) {
      ignoredMetadata = true;
    } else {
      const repLabel = words[from - 1] === 'to' ? words[from - 2] : words[from - 1];
      const leadingRepLabel = correction && !quantities.length && repsWords.has(repLabel);
      if (unit && leadingRepLabel) return unclear;
      quantities.push({ from, to, value, unit, reps: leadingRepLabel || repsWords.has(words[to]) });
    }
    from = to - 1;
  }
  if (!quantities.length || (mentionsWarmup && quantities.length !== 2)) return unclear;
  if (quantities.length > 2 || quantities.filter(value => value.unit).length > 1 ||
    quantities.filter(value => value.reps).length > 1) return { multipleSets: true };
  let [first, second] = quantities;
  if (second) {
    const between = words.slice(first.to, second.from)
      .filter((_, offset) => !named?.covered.has(first.to + offset)).join(' ');
    if (mentionsWarmup && /\b(?:after|before|following|then)\b/.test(between)) return unclear;
    if (/\bor\b/.test(between) || (/\band\b/.test(between) &&
      !(first.unit && second.reps || first.reps && second.unit))) return { multipleSets: true };
    const weightConnector = /^for(?: (?:about|around|roughly|a solid|a good))?$/.test(between);
    const repsConnector = /^(?:(?:rep|reps|repetitions) )?(?:at|with)(?: (?:about|around|roughly|a weight of))?$/.test(between);
    const weightFirst = Boolean(first.unit || weightConnector);
    const repsFirst = Boolean(second.unit || repsConnector);
    if (weightFirst === repsFirst) return { multipleSets: true };
    if (repsFirst) [first, second] = [second, first];
    if (first.reps || second.unit) return { multipleSets: true };
    if (!Number.isSafeInteger(second.value) || second.value <= 0) return unclear;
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
    return { intent: { kind: 'correct', metrics }, confidence, ...coverage, inferredCorrection: true };
  } else if (Number.isSafeInteger(first.value) && first.value > 0 &&
    !first.unit && (first.reps || (permitsBareCount && bareCount === words.slice(first.from, first.to).join(' ')))) {
    metrics.reps = first.value;
    confidence.reps = score(first.from, first.to);
  } else return null;
  const unitConfidence = first.unit ? { weightUnitConfidence: score(first.to, first.to + 1) } : {};
  if (correction) return { intent: { kind: 'correct', metrics }, confidence, ...unitConfidence, ...coverage };
  if (named && named.options.length > 1) return { options: named.options };
  const exercise = named?.options[0];
  const qualifierConfidence = exercise && named?.covered.size
    ? { exerciseQualifierConfidence: [...named.covered].reduce<number | null>((lowest, i) => {
      const value = score(i, i + 1);
      return lowest === null || value === null ? null : Math.min(lowest, value);
    }, Infinity) }
    : {};
  const exerciseNeedsConfirmation = named && (named.conflictingGrips || words.some((word, i) =>
    !named.covered.has(i) && (word === 'grip' || (exercise && exerciseQualifier.test(word)))));
  return metrics.reps === undefined ? null : {
    intent: { kind: 'log', metrics: { ...metrics, reps: metrics.reps }, ...(exercise && { exercise }) }, confidence,
    ...unitConfidence,
    ...qualifierConfidence,
    ...coverage,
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
  const known = scores.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const score = Math.min(...known);
  if (score < config.confirmAt) return 'reask';
  if (known.length !== scores.length || parsed.partialConfidence || needsReview(parsed, previous, config)) return 'confirm';
  const modifierScores = [parsed.weightUnitConfidence, parsed.exerciseQualifierConfidence];
  if (modifierScores.some(value => value === null || (value !== undefined && value < config.checkAt))) return 'confirm';
  if (score < config.checkAt) return 'confirm';
  return Math.min(score, ...modifierScores.map(value => value ?? score)) <= config.beepAbove ? 'check_me' : 'beep';
}

export function decideTranscript(parsed: Parsed, transcript: Transcript, previous?: Metrics, config = defaultConfidence): Decision {
  if (transcript.recognition !== 'on_device' || transcript.words?.some(word =>
    typeof word.confidence === 'number' && Number.isFinite(word.confidence))) {
    return decide(parsed, previous, config);
  }
  return parsed.intent.kind === 'log' && !needsReview(parsed, previous, config) ? 'beep' : 'confirm';
}

function needsReview(parsed: Parsed, previous: Metrics | undefined, config: ConfidenceConfig): boolean {
  if (parsed.inferredCorrection || parsed.exerciseNeedsConfirmation || parsed.speechRepair) return true;
  const metrics = 'metrics' in parsed.intent ? parsed.intent.metrics : {};
  const kg = (weight: Weight) => weight.value * (weight.unit === 'lb' ? 0.45359237 : 1);
  if (metrics.weight) {
    const plates = metrics.weight.value / (metrics.weight.unit === 'kg' ? config.kgIncrement : config.lbIncrement);
    if (Math.abs(plates - Math.round(plates)) > 1e-6 ||
      (previous?.weight && Math.abs(kg(metrics.weight) - kg(previous.weight)) > config.weightJumpKg)) return true;
  }
  return metrics.reps !== undefined && !!previous && Math.abs(metrics.reps - previous.reps) > config.repJump;
}
