import type { PlanDay, PlanExercise, WorkoutPlan } from './plan.ts';
import { describesPlanForMe, loggingRequest, mentionsCreation, planNoun, requestedPlanEnd } from './planIntent.ts';
import { parseCommandResult, type Exercise } from './voice.ts';

type Target = Pick<PlanExercise, 'sets' | 'reps' | 'maxReps' | 'failure'>;
type DraftDay = { name: string; exercises: { exercise: Exercise; target?: Target }[]; unknown: string[] };
export type PlanDraft = { name: string; count?: number; days: DraftDay[] };
type Reply = { kind: 'ask'; draft: PlanDraft; prompt: string } | { kind: 'save'; plan: WorkoutPlan } | { kind: 'cancel' };
const numbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const weekdays = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const splits = 'push|pull|legs|upper body|lower body|full body';
const spokenNumber = `(?:\\d+|${numbers.join('|')})`;
const dayName = `(?:day\\s+(${spokenNumber})|(${weekdays})|(${splits})\\s+day)\\b`;
const dayPattern = () => new RegExp(`\\b(?:(?:on|for)\\s+)?${dayName}[:,]?\\s*`, 'gi');
const dayPlanReference = new RegExp(`^of\\s+(?:my|our|the|this|current)\\s+${planNoun.source}\\s*(?:(?:to be\\b|:)\\s*)?`, 'i');
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const numeric = (text: string) => text.toLowerCase().replace(new RegExp(`\\b(${numbers.join('|')})\\b`, 'g'),
  word => String(numbers.indexOf(word)));
const negated = (text: string) => /\b(?:don't|don’t|do not|not|never)\b/i.test(text);
const pastPerformance = /^(?:i|we)\s+(?:did|performed|completed|finished|logged)\b/i;
const planObject = new RegExp(`^(?:i|we)\\s+(completed|finished|made|built|created|designed)\\s+(?:(writing|making|building|putting together)\\s+)?(?:(?:a|the|my|our|this)\\s+)?(?:workout\\s+)?(${planNoun.source})`, 'i');
const plannedDay = new RegExp(`^\\s+for\\s+(?:next\\s+)?${dayName}`, 'i');
const cancelPlan = new RegExp(`^(?:please\\s+)?(?:cancel|discard|forget|never mind|nevermind)(?:\\s+(?:(?:the|this|my)\\s+)?(?:${planNoun.source}|it|that)\\b)?[.!]?$`, 'i');
const savedPlanReference = new RegExp(`\\b(?:today's (?:session|workout)|(?:the |my )?(?:next|saved|planned) (?:session|workout|day)|(?:my|the|today's) ${planNoun.source})\\b`, 'i');
const afterWorkoutReport = /^(?:i|we)\s+(?:finished|completed)\s+(?:(?:my|our|the|this)\s+)?(?:workout|session)\s*[,;.!]\s*(?:and\s+)?(.+)$/i;
const pastTime = `(?:yesterday|last\\s+\\w+|this\\s+morning|earlier|(?:(?:${spokenNumber}|a|an|few)\\s+\\w+\\s+)?ago)\\b`;
const dayQualifier = `(?:for|on)\\s+(?:next\\s+)?${dayName}`;
const pastQualifier = new RegExp(`\\b${pastTime}`, 'i');
const performedDay = new RegExp(`^\\s+on\\s+${dayName}`, 'i');
const todayQualifier = /^\s+today\b(?!['’]s)/i;
const planName = new RegExp(`\\b(?:called|named)\\s+["“]?([^"”,;:.!?\\n]+?)["”]?(?=\\s+(?:with\\b|today\\b(?!['’]s)|${pastTime}|${dayQualifier})|[,;:.!?\\n]|$)`, 'i');
const leadingPlanName = new RegExp(`^\\s*${planName.source}`, 'i');
const targetPattern = /\b(\d+)\s*(?:x|×|by|times|sets?(?:\s+(?:of|and)|\s*,)?)\s*(?:(?:to\s+)?(failure)|(\d+)(?:\s*(?:-|–|to)\s*(\d+))?(?:\s*reps?)?)(?![\d.])\b/i;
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

export function planConversation(raw: string, previous: PlanDraft | null, catalogue: readonly Exercise[]): Reply | null {
  const nextRequest = afterWorkoutReport.exec(raw.trim())?.[1];
  if (nextRequest && requestedPlanEnd(nextRequest) !== undefined) {
    return planConversation(nextRequest, previous, catalogue);
  }
  const normalized = numeric(raw).trim();
  const requestEnd = requestedPlanEnd(normalized);
  if (requestEnd === undefined && loggingRequest.test(normalized)) return null;
  const describedPlan = planObject.exec(normalized);
  const detail = describedPlan ? normalized.slice(describedPlan[0].length) : '';
  const title = leadingPlanName.exec(detail);
  const qualifiersAndContent = detail.slice(title?.[0].length ?? 0);
  if (describedPlan && pastQualifier.test(qualifiersAndContent.split(':', 1)[0])) return null;
  const contents = qualifiersAndContent.replace(todayQualifier, '');
  if (describedPlan && /^(?:finished|completed)$/.test(describedPlan[1]) && !describedPlan[2]) {
    if (performedDay.test(contents)) return null;
    const explicitPlanContents = (title || describedPlan[3] === 'plan') && /^\s*:/.test(contents);
    if (!explicitPlanContents && !plannedDay.test(contents)) return null;
  }
  const text = describedPlan ? describedPlan[0] + contents : normalized;
  const isPlanTarget = targetPattern.test(text);
  if (!describedPlan && pastPerformance.test(text)) return null;
  const requested = requestEnd !== undefined;
  if (!describedPlan && !requested && (mentionsCreation.test(text) || describesPlanForMe.test(text))) return null;
  const matches = [...text.matchAll(dayPattern())].filter(match => !match[1] || Number(match[1]) >= 1 && Number(match[1]) <= 7);
  const referringToDraftDay = previous && matches.some(match => dayPlanReference.test(text.slice(match.index + match[0].length)));
  const creating = !referringToDraftDay && !negated(raw) && requested;
  if (!creating && !previous) return null;
  if (previous && cancelPlan.test(raw.trim())) {
    return { kind: 'cancel' };
  }
  if (negated(raw) || (!creating && /^(?:start|begin|switch to|move on to|log|undo|same again|that was)\b/i.test(raw.trim()))) return null;
  if (!creating) {
    const action = planAction(raw);
    const isDayCount = !previous?.count && /^\d+[.!]?$/.test(text);
    if (action && !(action.kind === 'start' && matches.length && isPlanTarget)) return null;
    if (!describedPlan && !isDayCount && !isPlanTarget && !matches.length && parseCommandResult({ text: raw }, catalogue)) return null;
  }
  const draft: PlanDraft = previous && !creating ? { ...previous, days: previous.days.map(day => ({
    ...day, exercises: day.exercises.map(exercise => ({ ...exercise })), unknown: [...day.unknown],
  })) } : { name: 'Workout plan', days: [] };
  const splitName = /\bpush[\s/,-]+pull[\s/,-]+legs\b/i.test(text) ? 'Push / Pull / Legs' :
    /\bupper[\s/,-]+lower\b/i.test(text) ? 'Upper / Lower' : /\bfull[- ]body\b/i.test(text) ? 'Full body' : undefined;
  const name = planName.exec(raw)?.[1].trim();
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
    const boundary = describedPlan ? describedPlan.index + describedPlan[0].length : creating ? requestEnd : undefined;
    let content = text.slice(boundary ?? 0);
    if (creating) content = content.replace(/^\s+for me\b/i, '');
    if (name && !title) content = content.replace(planName, '');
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
  const text = numeric(raw).replace(/’/g, "'").trim()
    .replace(/^(?:(?:okay|ok|alright|right|so|yeah|(?:(?:i'm|i am)\s+)?ready to|let's)\b[\s,;:.!?-]+)+/, '');
  if (negated(text) || loggingRequest.test(text)) return null;
  const action = text.replace(/^(?:(?:(?:can|could|would)\s+you|i want to|i'd like to)\s+)?(?:please\s+)?/, '');
  if (/^(?:what|which|how|when|why|do\s+(?:i|you|we|they)|does)\b/.test(action)) return null;
  if (/^(?:end|finish|complete)\s+(?:(?:this|the|my|today's)\s+)?(?:workout|session)(?:(?:\s+|\s*,\s*)(?:now|please))*[.!?]*$/.test(action)) {
    return { kind: 'finish' } as const;
  }
  if (!/^(?:start|begin|do|run|(?:(?:i'm|i am)\s+)?ready for)\b/.test(action)) return null;
  if (action.endsWith('?') && /\bor\b/i.test(action)) return null;
  const day = /\bday\s+(\d+)\b/.exec(action);
  const label = new RegExp(`\\b(${weekdays}|${splits})\\s+(?:day|session|workout)\\b`).exec(action)?.[1];
  if (!day && !label && !savedPlanReference.test(action)) return null;
  return { kind: 'start', index: day ? Number(day[1]) - 1 : undefined, label } as const;
}
