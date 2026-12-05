import { editablePlan, type PlanExercise, type SavedPlan, type WorkoutPlan } from './plan.ts';
import { routineEditReference, singleSetCount } from './planIntent.ts';
import { defaultRestSeconds, failureSafety, routinePreset, routineStyleTargets, type RoutineSplit } from './routinePresets.ts';
import { parseCommandResult, parseSpokenInteger, type Exercise } from './voice.ts';

export type RoutineRemoval = { kind: 'confirm'; plan: WorkoutPlan; prior: SavedPlan; text: string };
type Reply = { kind: 'say'; text: string } | { kind: 'preview'; plan: WorkoutPlan; text: string } |
  { kind: 'save'; plan: WorkoutPlan; prior?: SavedPlan } | { kind: 'cancel' } | { kind: 'discard' } | RoutineRemoval;

export const restPrompt = `How long should you rest between sets? Say “use default” for ${defaultRestSeconds} seconds, “90 seconds”, or “skip rest”.`;

const aliases = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const normalizeNumbers = (text: string) =>
  text.replace(new RegExp(`\\b(${aliases.join('|')})\\b`, 'gi'), word => String(aliases.indexOf(word.toLowerCase())));

export function restDuration(text: string) {
  const duration = /^(?:rest\s+(?:for\s+)?)?(.+?)\s*(seconds?|secs?|s|minutes?|mins?|m)$/i.exec(text.trim());
  if (!duration) return;
  const value = parseSpokenInteger(duration[1]);
  return value === undefined ? undefined : value * (/^m/i.test(duration[2]) ? 60 : 1);
}

export function routineTarget(text: string): Pick<PlanExercise, 'failure' | 'reps' | 'maxReps'> | undefined {
  const target = text.trim();
  if (/^(?:to )?failure$/i.test(target)) return { failure: true, reps: undefined, maxReps: undefined };
  const match = /^(.+?)(?:\s*(?:–|-|\bto\b)\s*(.+?))?(?:\s+reps?)?$/i.exec(target);
  if (!match) return;
  const reps = parseSpokenInteger(match[1]), maxReps = match[2] ? parseSpokenInteger(match[2]) : undefined;
  if (reps === undefined || reps < 1 || reps > 100 ||
      (match[2] && (maxReps === undefined || maxReps < reps || maxReps > 100))) return;
  return { reps, maxReps, failure: false };
}

const say = (text: string): Reply => ({ kind: 'say', text });
const singleSetEdit = new RegExp(`^${singleSetCount} set of (.+?\\s+reps?) to (.+)$`, 'i');
const trimRenameName = (name: string) => name.trim().replace(/[\s.!?]+$/, '');
const renameKey = (name: string) => trimRenameName(name).toLowerCase();
const namedRoutines = (plans: readonly SavedPlan[], name: string) =>
  plans.filter(plan => renameKey(plan.name) === renameKey(name));

type RenameMatch = { prior: SavedPlan; day?: number };
type RenameResolution = { matches: RenameMatch[]; trailingScope?: 'day' | 'routine'; needsRoutine?: boolean };

function dayRenameMatches(plans: readonly SavedPlan[], selector: string, explicit: boolean): RenameMatch[] {
  return plans.flatMap(prior => {
    const names = prior.days.map(day => day.dayName);
    const exact = (name: string) => names.findIndex(candidate => renameKey(candidate) === renameKey(name));
    const index = explicit ? findDayIndex(names, selector, renameKey) : exact(selector);
    const day = index < 0 && explicit ? exact(`day ${selector}`) : index;
    return day >= 0 && day < names.length ? [{ prior, day }] : [];
  });
}

function resolveRenameSelector(selector: string, plans: readonly SavedPlan[]): RenameResolution {
  const day = /^day\s+(.+)$/i.exec(selector);
  if (day) {
    const scope = /\s+(?:in|for|from)\s+(?:(?:my|the)\s+)?(?:(?:routine|plan)\s+)?/i.exec(day[1]);
    if (!scope) return { matches: dayRenameMatches(plans, day[1], true), trailingScope: 'day' };
    const scoped = namedRoutines(plans, day[1].slice(scope.index + scope[0].length));
    if (scoped.length !== 1) return { matches: [], needsRoutine: true };
    return { matches: dayRenameMatches(scoped, trimRenameName(day[1].slice(0, scope.index)), true) };
  }
  const routine = /^(?:(?:my|the)\s+)?(?:routine|plan)(?:\s+(.+))?$/i.exec(selector);
  if (routine && !routine[1]) return { matches: plans.map(prior => ({ prior })), trailingScope: 'routine' };
  const exact = namedRoutines(plans, selector);
  if (exact.length) return { matches: exact.map(prior => ({ prior })) };
  if (routine) return { matches: namedRoutines(plans, routine[1]).map(prior => ({ prior })) };
  return { matches: dayRenameMatches(plans, selector, false), trailingScope: 'day' };
}

function renameRoutine(detail: string, plans: readonly SavedPlan[], catalogue: readonly Exercise[]): Reply {
  let needsRoutine = false;
  let needsDay = false;
  for (const delimiter of detail.matchAll(/\s+to(?=\s)/gi)) {
    const selector = trimRenameName(detail.slice(0, delimiter.index));
    let replacement = detail.slice(delimiter.index + delimiter[0].length).trim();
    const resolved = resolveRenameSelector(selector, plans);
    if (resolved.needsRoutine || resolved.matches.length > 1) needsRoutine = true;
    let matches = resolved.matches;
    if (resolved.trailingScope) {
      for (const marker of replacement.matchAll(/\s+(?:in|for|from)\s+(?:my\s+)?(?:routine|plan)\s+/gi)) {
        const beforeScope = replacement.slice(0, marker.index);
        if (resolved.trailingScope === 'routine' && matches.length === 1 && !/[.!?]$/.test(beforeScope)) continue;
        const scoped = namedRoutines(plans, replacement.slice(marker.index + marker[0].length));
        if (!scoped.length) continue;
        if (scoped.length > 1) {
          needsRoutine = true;
          matches = [];
          break;
        }
        matches = resolved.trailingScope === 'routine' ? scoped.map(prior => ({ prior })) :
          resolveRenameSelector(selector, scoped).matches;
        if (resolved.trailingScope === 'day' && !matches.length) needsDay = true;
        replacement = beforeScope;
        break;
      }
    }
    const name = trimRenameName(replacement);
    if (matches.length !== 1 || !name) continue;
    const { prior, day } = matches[0];
    const plan = editablePlan(prior, catalogue);
    if (day === undefined) plan.name = name;
    else plan.days[day].name = name;
    return { kind: 'save', plan, prior };
  }
  return say(needsDay || (!needsRoutine && /^day\s+/i.test(detail))
    ? 'Which day? Say “rename day 2 to” and the new name.'
    : 'Which routine? Use its name or add “in routine” and its name to your request.');
}

function findDayIndex(names: readonly string[], name: string, key = (value: string) => value.toLowerCase()) {
  const index = /^(\d+)$/.exec(normalizeNumbers(name));
  return index ? Number(index[1]) - 1 : names.findIndex(candidate => key(candidate) === key(name));
}

const editFiller = '(?:please|thanks|thank\\s+you|now|for\\s+me)';
const leadingEditFillers = new RegExp(`^(?:${editFiller}(?:[\\s,;:.!?]+|$))+`, 'i');
const trailingEditFillers = new RegExp(`(?:(?:^|[\\s,;:.!?]+)${editFiller})+[\\s,;:.!?]*$`, 'i');
const stripEditFillers = (text: string) => text.trim().replace(leadingEditFillers, '').replace(trailingEditFillers, '');
const exerciseReference = (name: string) => stripEditFillers(stripEditFillers(name).replace(/^exercise\s+/i, ''));
const exerciseKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const exerciseModifier = /^(?:incline[ds]?|decline[ds]?|flat|seated|standing|lying|kneeling|assisted|weighted|bodyweight|barbells?|dumbbells?|kettlebells?|cables?|machine|smith|front|back|wide|narrow|neutral|close|reverse|grip|unilateral|single|alternating|arms?|legs?)$/;
const dumbbellPress = /^(?:dumbbell|db) press$/i;

function routineExerciseMatches(days: WorkoutPlan['days'], name: string) {
  const key = exerciseKey(exerciseReference(name));
  if (!key) return [];
  const entries = days.flatMap(day => day.exercises.map(item => ({ day, item })));
  const find = (query: string) => {
    const queryTokens = new Set(query.split(' '));
    let bestTier = Infinity, fewestModifiers = Infinity;
    let matches: typeof entries = [];
    for (const entry of entries) {
      const { exercise } = entry.item;
      const names = [exercise.name, ...exercise.aliases].map(exerciseKey);
      const exact = names.includes(query) || (names[0] === 'dumbbell bench press' && dumbbellPress.test(query));
      const phrase = names.some(name => ` ${name} `.includes(` ${query} `));
      const tokens = names[0].split(' ');
      if (!exact && !phrase && !names.some(name => {
        const words = name.split(' ');
        return [...queryTokens].every(token => words.includes(token));
      })) continue;
      const tier = exact ? 0 : phrase ? 1 : 2;
      const modifiers = exact ? 0 : tokens.filter(token => !queryTokens.has(token) && exerciseModifier.test(token)).length;
      if (tier < bestTier || (tier === bestTier && modifiers < fewestModifiers)) {
        bestTier = tier;
        fewestModifiers = modifiers;
        matches = [];
      }
      if (tier === bestTier && modifiers === fewestModifiers) matches.push(entry);
    }
    return matches;
  };
  const matches = find(key);
  return matches.length || !dumbbellPress.test(key) ? matches : find('dumbbell bench');
}

export function routineRemovalReply(raw: string, removal: RoutineRemoval): Reply | null {
  const text = raw.trim().replace(/[.!?]+$/, '');
  if (/^(?:confirm|yes(?:,? please)?)$/i.test(text)) return { kind: 'save', plan: removal.plan, prior: removal.prior };
  if (/^(?:discard|cancel|no(?:,? thanks)?)$/i.test(text)) return { kind: 'discard' };
  return /^(?:maybe|not sure|i(?:'|’)m not sure)$/i.test(text) ? say(removal.text) : null;
}

export function routineConversation(raw: string, plans: readonly SavedPlan[], catalogue: readonly Exercise[],
  preview: WorkoutPlan | null, drafting = false, removal?: RoutineRemoval): Reply | null {
  const text = raw.trim().replace(/[.!?]+$/, '');
  if (removal) {
    const reply = routineRemovalReply(text, removal);
    if (reply) return reply;
  }
  if (preview) {
    if (/^(?:cancel|discard)(?: (?:the )?(?:routine|plan))?$/i.test(text)) return { kind: 'cancel' };
    const skip = /^(?:skip(?: rest)?|no rest(?: timer)?)$/i.test(text);
    const rest = /^(?:use (?:the )?default|default|save(?: (?:it|routine|plan))?)$/i.test(text) ? defaultRestSeconds : restDuration(text);
    if (skip || rest !== undefined) {
      if (rest !== undefined && rest > 3600) return say('Rest must be 0–3600 seconds.');
      return { kind: 'save', plan: { ...preview, days: preview.days.map(day => ({
        ...day, exercises: day.exercises.map(item => ({ ...item, restSeconds: rest })),
      })) } };
    }
    const style = /^(?:use |switch to |make it )?(?:2|two) sets to failure$/i.test(text) ? routineStyleTargets.Failure :
      /^(?:use |switch to |make it )?(?:rep range|(?:3|three) sets of (?:8|eight)\s*(?:-|–|to)\s*(?:12|twelve)(?: reps)?)$/i.test(text) ?
        routineStyleTargets['Rep range'] : undefined;
    if (style) {
      const plan = { ...preview, days: preview.days.map(day => ({
        ...day, exercises: day.exercises.map(item => ({ ...item, ...style })),
      })) };
      const choice = style.failure ? `2 sets to failure per exercise. ${failureSafety}` : '3 sets of 8–12 reps per exercise.';
      return { kind: 'preview', plan, text: `${choice} ${restPrompt}` };
    }
  }
  const renameCommand = /^(?:please\s+)?rename\s+(.+)$/i.exec(raw.trim());
  if (renameCommand) return renameRoutine(renameCommand[1], plans, catalogue);
  if (/\b(?:don't|don’t|do not|not|never)\b/i.test(text)) return null;
  if (/\b(?:suggest|recommend)\b.*\b(?:workout|routine|plan)\b/i.test(text)) {
    const split: RoutineSplit = /\b(?:ppl|push[ /,-]+pull[ /,-]+legs)\b/i.test(text) ? 'Push / Pull / Legs' :
      /\bupper[ /,-]+lower\b/i.test(text) ? 'Upper / Lower' : 'Full body';
    const failure = /\bfailure\b/i.test(text);
    const plan = routinePreset(split, failure ? 'Failure' : 'Rep range');
    const exercises = plan.days.map(day => `${day.name}: ${day.exercises.map(item => item.exercise.name).join(', ')}`).join('. ');
    const choice = failure ? `2 sets to failure per exercise. ${failureSafety}` :
      '3 sets of 8–12 reps per exercise. You can also say “two sets to failure”.';
    return { kind: 'preview', plan, text: `${exercises}. ${choice} ${restPrompt}` };
  }
  const editText = stripEditFillers(text);
  if (/^move on\b/i.test(editText)) return null;

  const command = /^(add|remove|swap|move|(?:set|change) (?:reps|rest|sets)(?: for)?)\b\s+(.+)$/i.exec(editText);
  if (!command) return null;
  const verb = command[1].toLowerCase();
  let detail = command[2].trim(), requestedRoutine: string | undefined, dayName: string | undefined;
  const routineSuffix = routineEditReference.exec(detail);
  if (routineSuffix) { requestedRoutine = routineSuffix[1] ?? routineSuffix[2]; detail = detail.slice(0, routineSuffix.index); }
  const daySuffix = /\s+(?:to|on|in)\s+day\s+(.+)$/i.exec(detail);
  if (daySuffix) { dayName = daySuffix[1]; detail = detail.slice(0, daySuffix.index); }
  if (verb === 'add' && !routineSuffix && !dayName) {
    const workoutSet = parseCommandResult({ text: editText }, catalogue);
    if (workoutSet && 'intent' in workoutSet && workoutSet.intent.kind === 'log') return null;
  }
  if (drafting && !routineSuffix && verb === 'add' && /^day\s+\d+\b/i.test(normalizeNumbers(detail))) return null;
  const addedSet = verb === 'add' ? singleSetEdit.exec(detail) : null;
  if (addedSet) detail = `a set to ${addedSet[2]}`;
  const setRequest = /^(?:(.+?) sets? (?:to|from) (.+)|(?:a |one )?set (?:to|from) (.+))$/i.exec(detail);
  const countText = setRequest?.[1];
  const setCount = !countText || /^a$/i.test(countText) ? 1 : parseSpokenInteger(countText);
  const setChange = setCount === undefined ? null : setRequest;
  const dayChange = /^day\s+(.+)$/i.exec(detail);
  const resolve = (name: string) => {
    name = exerciseReference(name);
    if (dumbbellPress.test(name)) name = 'dumbbell bench';
    const found = parseCommandResult({ text: `start ${name}` }, catalogue);
    return found && 'intent' in found && found.intent.kind === 'start' && found.intent.exercise?.repBased !== false ?
      found.intent.exercise : undefined;
  };
  const addition = /^(.+?)(?:\s+(\d+)\s*(?:[x×]|sets?(?:\s+of|\s*,)?)\s*(\d+(?:\s*(?:-|–|to)\s*\d+)?(?:\s+reps?)?|(?:to\s+)?failure))?$/i;
  const additionParts = (value: string) => {
    const normalized = normalizeNumbers(value);
    const repsOnly = /^(.+?)\s+for\s+(.+\s+reps?)$/i.exec(normalized);
    const match = addition.exec(normalized);
    return { name: repsOnly?.[1] ?? match?.[1] ?? value, sets: Number(match?.[2] ?? 3), target: repsOnly?.[2] ?? match?.[3] ?? '8–12' };
  };
  if ((verb === 'add' || verb === 'remove') && !setChange && !dayChange && !routineSuffix && !dayName &&
      !/^exercise\s+/i.test(detail)) {
    if (drafting) return null;
    if (verb === 'remove' && (!plans.length || (!resolve(detail) &&
        !plans.some(plan => routineExerciseMatches(editablePlan(plan, catalogue).days, detail).length)))) return null;
  }
  if (!requestedRoutine && plans.length > 1) return say('Which routine? Add “in routine” and its name to your request.');
  const matches = requestedRoutine ? plans.filter(plan => plan.name.toLowerCase() === requestedRoutine.toLowerCase()) : plans;
  if (matches.length > 1) return say('More than one routine has that name. Rename one in Routines first.');
  const prior = matches[0];
  if (!prior) return say(requestedRoutine ? `No routine named “${requestedRoutine}”.` : 'Create a routine before editing it.');
  const plan = editablePlan(prior, catalogue);
  const save = (): Reply => ({ kind: 'save', plan, prior });
  const confirmRemoval = (label: string): RoutineRemoval => ({
    kind: 'confirm', plan, prior, text: `Remove ${label} from ${plan.name}? Say or type “confirm” or “cancel”.`,
  });

  const addExercise = (value: string) => {
    const parts = additionParts(value);
    const exercise = resolve(parts.name);
    const target = routineTarget(parts.target);
    return exercise && target ? { exercise, sets: parts.sets, ...target, restSeconds: defaultRestSeconds } : undefined;
  };
  if (verb === 'add' && dayChange) {
    const [, name, exercise] = /^(.+?)\s+with\s+(.+)$/i.exec(dayChange[1]) ?? [];
    const item = exercise && addExercise(exercise);
    if (!item) return say('Say “add day” and its name, then “with” an exercise and optional targets.');
    plan.days.push({ name, exercises: [item] });
    return save();
  }
  const findDay = (name: string) => plan.days[findDayIndex(plan.days.map(day => day.name), name)];
  if (verb === 'remove' && dayChange) {
    const day = findDay(dayChange[1]);
    if (!day) return say('No matching day in that routine.');
    if (plan.days.length === 1) return say('A routine must have at least one day.');
    plan.days.splice(plan.days.indexOf(day), 1);
    return confirmRemoval(day.name);
  }
  if (verb === 'move' && dayChange) {
    const move = /^(.+?)\s+to (?:position\s+)?(\d+)$/i.exec(normalizeNumbers(dayChange[1]));
    const day = move && findDay(move[1]);
    const position = move ? Number(move[2]) - 1 : -1;
    if (!day || position < 0 || position >= plan.days.length) return say('Say “move day 2 to position 1” with positions in the routine.');
    plan.days.splice(plan.days.indexOf(day), 1);
    plan.days.splice(position, 0, day);
    return save();
  }
  const targetedDay = dayName ? findDay(dayName) : undefined;
  if (dayName && !targetedDay) return say('No matching day in that routine.');
  if (verb === 'add' && !setChange) {
    if (!dayName && plan.days.length > 1) return say('Which day? Add “on day” and its name or number.');
    const day = targetedDay ?? plan.days[0];
    if (!day) return say('No matching day in that routine.');
    const item = addExercise(detail);
    if (!item) return say('Which exercise should I add? Use its full name.');
    day.exercises.push(item);
    return save();
  }
  const valueFirst = /^(?:set|change)\b/.test(verb) ? /^to\s+(.+?)\s+for\s+(.+)$/i.exec(detail) : null;
  const pair = valueFirst ? [valueFirst[0], valueFirst[2], valueFirst[1]] :
    verb === 'swap' ? /^(.+?)\s+(?:for|with)\s+(.+)$/i.exec(detail) :
    /^(?:set|change|move)\b/.test(verb) ? /^(.+?)\s+to\s+(.+)$/i.exec(detail) : null;
  const exerciseName = setChange ? setChange[2] ?? setChange[3] : pair?.[1] ?? detail;
  const candidates = routineExerciseMatches(targetedDay ? [targetedDay] : plan.days, exerciseName);
  if (!candidates.length) return say(`No matching exercise ${targetedDay ? 'on that day' : 'in that routine'}. Use its full name.`);
  if (candidates.length > 1) return say(`Which exercise? Matches: ${candidates.map(({ day, item }) =>
    `${item.exercise.name} on ${day.name}`).join(', ')}.`);
  const { day, item } = candidates[0];
  const index = day.exercises.indexOf(item);
  if (setChange && (verb === 'add' || verb === 'remove')) {
    if (!setCount) return say('Specify how many sets to add or remove.');
    if (addedSet) {
      const target = routineTarget(addedSet[1]);
      if (!target || item.failure || item.reps !== target.reps || item.maxReps !== target.maxReps) {
        return say('That exercise uses a different rep target. Add a set without specifying reps, or change the exercise’s rep target.');
      }
    }
    item.sets += (verb === 'add' ? 1 : -1) * setCount;
  } else if (verb === 'remove') {
    if (day.exercises.length === 1) return say('A day must have at least one exercise.');
    day.exercises.splice(index, 1);
    return confirmRemoval(`${item.exercise.name} on ${day.name}`);
  } else if (verb === 'swap') {
    const replacement = pair && resolve(pair[2]);
    if (!replacement) return say('Say “swap” followed by the old exercise and “for” the new exercise.');
    item.exercise = replacement;
  } else if (verb === 'move') {
    const position = Number(normalizeNumbers(pair?.[2].replace(/^position\s+/i, '') ?? '')) - 1;
    if (!Number.isInteger(position) || position < 0 || position >= day.exercises.length) return say('Choose a position on that day.');
    day.exercises.splice(index, 1);
    day.exercises.splice(position, 0, item);
  } else if (verb.includes('reps')) {
    const target = pair && routineTarget(pair[2]);
    if (!target) return say('Choose a rep count, a range like 8–12, or failure.');
    Object.assign(item, target);
  } else if (verb.includes('rest')) {
    const rest = pair && (/^(?:none|off|skip)$/i.test(pair[2]) ? null : restDuration(pair[2]));
    if (rest === undefined || !pair) return say('Choose a rest duration, like 90 seconds, or say “none”.');
    item.restSeconds = rest ?? undefined;
  } else if (verb.includes('sets')) {
    item.sets = Number(normalizeNumbers(pair?.[2].replace(/\s+sets?$/i, '') ?? ''));
  }
  return save();
}
