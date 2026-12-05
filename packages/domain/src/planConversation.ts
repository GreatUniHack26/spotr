import type { PlanDay, PlanExercise, WorkoutPlan } from './plan.ts';
import { hasFutureWorkoutIntent, isQuestionClause, isWorkoutQuestion, nextWorkoutProposalLead, parseCommandResult, type Exercise } from './voice.ts';

type Target = Pick<PlanExercise, 'sets' | 'reps' | 'maxReps' | 'failure'>;
type DraftDay = { name: string; exercises: { exercise: Exercise; target?: Target }[]; unknown: string[] };
export type PlanDraft = { name: string; count?: number; days: DraftDay[] };
type Reply = { kind: 'ask'; draft: PlanDraft; prompt: string } | { kind: 'save'; plan: WorkoutPlan } | { kind: 'cancel' };
const numbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const weekdays = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const splits = 'push|pull|legs|upper body|lower body|full body';
const dayPattern = () => new RegExp(`\\b(?:day\\s+(\\d+)|(?:(?:on|for)\\s+)?(${weekdays})|(${splits})\\s+day)\\b[:,]?\\s*`, 'gi');
const dayPlanReference = /^of\s+(?:my|our|the|this|current)\s+(?:plan|routine)\b\s*(?:to be\s+)?/i;
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const numeric = (text: string) => text.toLowerCase().replace(new RegExp(`\\b(${numbers.join('|')})\\b`, 'g'),
  word => String(numbers.indexOf(word)));
const negated = (text: string) => /\b(?:don't|don’t|do not|not|never)\b/i.test(text);
const planNoun = /\b(?:plan|routine|(?:weekly|\d+[- ]day) workout schedule)\b/i;
const pastPerformance = /^(?:i|we)\s+(?:did|performed|completed|finished|logged)\b/i;
const planObject = /^(?:i|we)\s+(?:did|performed|completed|finished|logged|made|built|created|designed)\s+(?:(?:writing|making|building|putting together)\s+)?(?:(?:a|the|my|our|this)\s+)?(?:workout\s+)?plan\b/i;
const afterWorkoutReport = /^(?:i|we)\s+(?:finished|completed)\s+(?:(?:my|our|the|this)\s+)?(?:workout|session)\s*[,;.!]\s*(?:and\s+)?(.+)$/i;
const createVerb = 'create|make|build|design|set up|put together|plan out|save|give me|help me with';
const addressedRequest = new RegExp(`^(?:please\\s+)?(?:(?:(?:can|could|would|will) you\\s+(?:please\\s+)?|let['’]s\\s+)?(?:${createVerb})|i (?:need|want|would like)|i['’]d like)\\b`, 'i');
const planForMe = /^(?:(?:a|the)\s+)?(?:(?:workout|training)\s+)?(?:plan|routine)\s+for me\b/i;
const mentionsCreation = new RegExp(`\\b(?:${createVerb}|created|made|built|designed|saved)\\b.*${planNoun.source}`, 'i');
const requestsPlan = (text: string) => planNoun.test(text) && (addressedRequest.test(text) || planForMe.test(text));
const nameCapture = /["“]?([^"”,;:.!?\n]+?)["”]?(?=\s+with\b|[,;:.!?\n]|$)/;
const planName = new RegExp(`\\b(?:called|named)\\s+${nameCapture.source}`, 'i');
const namedPlan = new RegExp(`\\b(plan|routine|workout schedule)(?:\\s*,\\s*|\\s+)${planName.source}`, 'i');
const renamePlan = new RegExp(`^(?:(?:can|could|would|will) you\\s+|please\\s+)*(?:name|call|rename)\\s+(?:(?:the|my|our|this|current)\\s+)*(?:(?:workout|training)\\s+)?(?:plan|routine|workout)\\s+(?:(?:as|to)\\s+)?${nameCapture.source}`, 'i');
const targetPattern = /\b(\d+)\s*(?:x|×|by|times|sets?(?:\s+(?:of|and)|\s*,)?)\s*(?:(?:to\s+)?(failure)|(\d+)(?:\s*(?:-|–|to)\s*(\d+))?(?:\s*reps?)?)(?![\d.])\b/i;
const asksForChoice = (text: string) => /\bor (?:just )?rest\b/.test(text) ||
  (/\bor\b/.test(text) && isWorkoutQuestion(text));
const getTarget = (text: string) => {
  const match = targetPattern.exec(text);
  if (!match) return undefined;
  const sets = Number(match[1]), reps = Number(match[3]), maxReps = match[4] ? Number(match[4]) : undefined;
  if (sets < 1 || sets > 20) return;
  if (match[2]) return { sets, failure: true };
  if (reps >= 1 && reps <= 100 && (maxReps === undefined || (maxReps >= reps && maxReps <= 100))) {
    return { sets, reps, ...(maxReps === undefined ? {} : { maxReps }) };
  }
};

function addExercises(day: DraftDay, text: string, catalogue: readonly Exercise[]) {
  const cleaned = text.replace(/^\s*(?:(?:let'?s (?:do|add)|use|i (?:want|do|would like)|i'?ll do|it should have|with|do|include|add|has|is)\s+)+/i, '')
    .replace(/\b(?:please|thanks)\s*[.!]?$/i, '').trim();
  if (!cleaned) return;
  let corrections = day.unknown.length;
  const each = /\b(?:for each|each|for all of them|for all)\s*\.?$/i.test(cleaned);
  const common = each ? getTarget(cleaned) : undefined;
  const exercises = cleaned.replace(new RegExp(targetPattern.source, 'gi'), target => target.replace(/\s*(?:\band\b|,)\s*/i, ' of '));
  for (const piece of exercises.replace(/\b(?:for each|each|for all of them|for all)\s*\.?$/i, '').split(/[,;\n]|\s+(?:and|plus|then)\s+/i)) {
    const part = piece.trim().replace(/[.!?]+$/, '');
    if (!part) continue;
    const target = getTarget(part) ?? common;
    const name = part.replace(targetPattern, '').replace(/\s+(?:for|at|of)\s*$/, '').trim();
    if (!name && target) {
      const missing = day.exercises.filter(exercise => !exercise.target);
      for (const entry of each ? missing : missing.slice(0, 1)) entry.target = target;
      continue;
    }
    if (!name) continue;
    const found = parseCommandResult({ text: `start ${name}` }, catalogue);
    if (!found || !('intent' in found) || found.intent.kind !== 'start' || !found.intent.exercise) {
      day.unknown.push(name);
      continue;
    }
    const exercise = found.intent.exercise;
    if (corrections > 0) { day.unknown.shift(); corrections--; }
    const prior = day.exercises.find(entry => entry.exercise.id === exercise.id);
    if (prior) prior.target = target ?? prior.target;
    else day.exercises.push({ exercise, target });
  }
  if (common) for (const exercise of day.exercises) exercise.target ??= common;
}

export function planConversation(
  raw: string, previous: PlanDraft | null, catalogue: readonly Exercise[], { explicitOnly = false } = {},
): Reply | null {
  const nextRequest = afterWorkoutReport.exec(raw.trim())?.[1];
  if (nextRequest && requestsPlan(nextRequest)) {
    return planConversation(nextRequest, previous, catalogue, { explicitOnly });
  }
  const renaming = previous && renamePlan.exec(raw.trim());
  const named = namedPlan.exec(raw);
  const name = (renaming ? renaming[1] : named?.[2])?.trim();
  const details = renaming ? raw.trim().slice(renaming[0].length)
    : named ? raw.slice(0, named.index) + named[1] + raw.slice(named.index + named[0].length) : raw;
  const text = numeric(details).trim();
  const isPlanTarget = targetPattern.test(text);
  const describedPlan = planObject.exec(text);
  if (!describedPlan && pastPerformance.test(text)) return null;
  const requested = requestsPlan(text);
  if (!describedPlan && !requested && mentionsCreation.test(text)) return null;
  const matches = [...text.matchAll(dayPattern())].filter(match => !match[1] || Number(match[1]) >= 1 && Number(match[1]) <= 7);
  const referringToDraftDay = previous && matches.some(match => dayPlanReference.test(text.slice(match.index + match[0].length)));
  const creating = !referringToDraftDay && !negated(raw) && requested;
  if (!creating && !previous) return null;
  if (explicitOnly && !creating && !name) return null;
  if (previous && /^(?:please\s+)?(?:cancel|discard|forget|never mind|nevermind)(?:\s+(?:(?:the|this|my)\s+)?(?:plan|routine|it|that))?[.!]?$/i.test(raw.trim())) {
    return { kind: 'cancel' };
  }
  if (negated(raw) || (!creating && /^(?:start|begin|switch to|move on to|log|undo|same again|that was)\b/i.test(raw.trim()))) return null;
  if (!creating) {
    if (text.split(/(?<=[.!?;,])\s+/).slice(1).some(isQuestionClause)) return null;
    const dayLead = matches.length ? text.slice(0, matches[0].index).trim()
      .replace(nextWorkoutProposalLead, '').replace(/^\s*[,;:]?\s*/, '') : '';
    const proposesDay = matches.length > 0 && isPlanTarget && !asksForChoice(text) &&
      /^(?:(?:can|could|should) (?:i|we) do|let['’]s do)?$/.test(dayLead);
    if (!name && !describedPlan && !proposesDay && isWorkoutQuestion(raw)) return null;
    const action = planAction(raw);
    const isDayCount = !previous?.count && /^\d+[.!]?$/.test(text);
    if (action && !(action.kind === 'start' && matches.length && isPlanTarget) &&
      !(action.kind === 'startAdvice' && proposesDay)) return null;
    if (!renaming && !describedPlan && !isDayCount && !isPlanTarget && !matches.length && parseCommandResult({ text: raw }, catalogue)) return null;
  }
  const draft: PlanDraft = previous && !creating ? { ...previous, days: previous.days.map(day => ({
    ...day, exercises: day.exercises.map(exercise => ({ ...exercise })), unknown: [...day.unknown],
  })) } : { name: 'Workout plan', days: [] };
  const splitName = /\bpush[\s/,-]+pull[\s/,-]+legs\b/i.test(text) ? 'Push / Pull / Legs' :
    /\bupper[\s/,-]+lower\b/i.test(text) ? 'Upper / Lower' : /\bfull[- ]body\b/i.test(text) ? 'Full body' : undefined;
  if (name) draft.name = name;
  else if (creating && splitName) draft.name = splitName;
  const countPattern = /\b(\d+)\s*[- ]?\s*days?\b(?:\s+(?:a|per|each)\s+week)?/i;
  const count = countPattern.exec(text) ?? (!draft.count && /^(\d+)[.!]?$/.exec(text));
  if (count) {
    const n = Number(count[1]);
    if (n < 1 || n > 7) return { kind: 'ask', draft, prompt: 'How many training days? Choose between 1 and 7.' };
    draft.count = n;
    draft.days.length = Math.min(n, draft.days.length);
  }
  const dayAt = (index: number, label = `Day ${index + 1}`) => {
    while (draft.days.length <= index) draft.days.push({ name: `Day ${draft.days.length + 1}`, exercises: [], unknown: [] });
    const day = draft.days[index];
    if (label !== `Day ${index + 1}`) day.name = label;
    return day;
  };
  if (matches.length) {
    matches.forEach((match, i) => {
      const label = match[1] ? `Day ${match[1]}` : capitalize(match[2] ?? match[3]);
      const existing = draft.days.findIndex(day => day.name === label);
      const empty = draft.days.findIndex(day => day.exercises.length === 0 && /^Day \d+$/.test(day.name));
      const index = match[1] ? Number(match[1]) - 1 : existing >= 0 ? existing : empty >= 0 ? empty : draft.days.length;
      if (index >= 7 || (draft.count && index >= draft.count)) return;
      addExercises(dayAt(index, label), text.slice(match.index + match[0].length, matches[i + 1]?.index)
        .replace(dayPlanReference, '')
        .replace(/[\s,;]+(?:and\s*)?$/, ''), catalogue);
    });
  } else {
    const boundary = describedPlan ?? (creating ? /\b(?:plan|routine)\b/.exec(text) : null);
    let content = boundary ? text.slice(boundary.index + boundary[0].length)
      : named && !renaming ? numeric(raw.slice(0, named.index) + raw.slice(named.index + named[0].length)).trim() : text;
    if (creating && planForMe.test(text)) content = content.replace(/^\s+for me\b/i, '');
    if (count) {
      const prefix = /^\s*(?:i\s+(?:(?:can|want to|would like to)\s+)?(?:train|work out|do)|(?:let'?s\s+)?do|i have|probably|about)\s*/i;
      content = content.replace(new RegExp(prefix.source + countPattern.source, 'i'), '');
    }
    content = content.replace(countPattern, '').replace(/^[\s,;:.!-]+|[\s,;:.!-]+$/g, '');
    if (count && content === count[1]) content = '';
    const incomplete = draft.days.findIndex(day => !day.exercises.length || day.unknown.length > 0 || day.exercises.some(exercise => !exercise.target));
    if (content) addExercises(dayAt(incomplete >= 0 ? incomplete : Math.min(draft.days.length, (draft.count ?? 7) - 1)), content, catalogue);
  }
  if (!draft.count) return { kind: 'ask', draft, prompt: 'How many days a week do you want to train?' };
  for (let index = 0; index < draft.count; index++) {
    const day = draft.days[index];
    const label = day?.name ?? `Day ${index + 1}`;
    if (day?.unknown.length) return { kind: 'ask', draft, prompt: `Which exercise did you mean by “${day.unknown[0]}” for ${label}?` };
    if (!day?.exercises.length) return { kind: 'ask', draft, prompt: `Which exercises do you want for ${label}?` };
    const missing = day.exercises.find(exercise => !exercise.target);
    if (missing) return { kind: 'ask', draft, prompt: `How many sets and reps for ${missing.exercise.name} on ${label}?` };
  }
  const days: PlanDay[] = draft.days.slice(0, draft.count).map(day => ({
    name: day.name, exercises: day.exercises.map(({ exercise, target }) => ({ exercise, ...target! })),
  }));
  return { kind: 'save', plan: { name: draft.name, days } };
}

export function planAction(raw: string) {
  const text = numeric(raw).replace(/’/g, "'").trim();
  if (negated(text)) return null;
  if (/^(?:(?:can you|could you|would you|let's|i want to|i'd like to)\s+)?(?:please\s+)?(?:end|finish|complete)\s+(?:(?:this|the|my|today's)\s+)?(?:workout|session)(?:(?:\s+|\s*,\s*)(?:now|please))*[.!?]*$/.test(text)) {
    return { kind: 'finish' } as const;
  }
  const [opening, ...followUps] = text.split(/(?<=[.!?;])\s+|(?<=,)\s+(?!or\b)/);
  if (nextWorkoutProposalLead.test(opening.replace(/^please\s+/, ''))) return { kind: 'startAdvice' } as const;
  if (hasFutureWorkoutIntent(raw)) return { kind: 'futureAdvice' } as const;
  if (!/\b(?:start|begin|do|run|ready for)\b/.test(text)) return null;
  const advice = /\b(?:should (?:i|we)|do you think)\b/.test(opening) || asksForChoice(opening) ||
    followUps.some(clause => /^or\b/.test(clause) && asksForChoice(clause));
  if (!advice && isWorkoutQuestion(text) &&
    !/^(?:please\s+)?(?:(?:can|could|should|would|will) (?:i|we|you)\s+|let's\s+)?(?:please\s+)?(?:start|begin|do|run|ready for)\b/.test(text)) return null;
  const day = /\bday\s+(\d+)\b/.exec(text);
  const label = new RegExp(`\\b(${weekdays}|${splits})\\s+(?:day|session|workout)\\b`).exec(text)?.[1];
  if (!day && !label && !/\b(?:today's (?:session|workout)|(?:the |my )?(?:next|saved|planned) (?:session|workout|day)|(?:my|the|today's) (?:plan|routine))\b/.test(text)) return null;
  if (advice) return { kind: 'startAdvice' } as const;
  return { kind: 'start', index: day ? Number(day[1]) - 1 : undefined, label } as const;
}
