import { defaultExerciseCatalogue } from './exercises.ts';
import { estimatedOneRepMax, progressiveLoad, repsAtLoad, rpeToRir } from './strength.ts';
import { parseCommandResult, parseWeightQuantity, type Exercise, type Metrics, type Unit, type Weight } from './voice.ts';
import { metricsFor, replay, type Block, type WorkoutEvent } from './workout.ts';

const equipmentTerms = {
  dumbbell: 'dumbbells?|dbs?',
  barbell: 'barbells?',
  bench: 'benches|bench',
  rack: '(?:squat |power )?racks?',
  cable: '(?:cable |pulldown )?(?:station|stack)s?|cables?',
  machine: 'machines?',
  kettlebell: 'kettlebells?|kbs?',
  band: '(?:resistance )?bands?',
  pullupBar: 'pull up bars?|pullup bars?',
  ball: '(?:exercise|stability|swiss) balls?',
  bodyweight: 'body ?weight|no equipment|just the floor',
} as const;
type Equipment = keyof typeof equipmentTerms;
type GroupEntry = readonly [name: string, ...equipment: Equipment[]];

const groups: readonly (readonly GroupEntry[])[] = [
  [
    ['Chest Press (Machine)', 'machine'], ['Barbell Bench Press - Medium Grip', 'barbell', 'bench'],
    ['Dumbbell Bench Press', 'dumbbell', 'bench'], ['Dumbbell Floor Press', 'dumbbell'],
    ['Pushups', 'bodyweight'], ['Cable Chest Press', 'cable'], ['Smith Machine Bench Press', 'machine', 'bench'],
    ['Incline Dumbbell Press', 'dumbbell', 'bench'], ['Incline Cable Chest Press', 'cable', 'bench'],
  ],
  [
    ['Wide-Grip Lat Pulldown', 'cable'], ['Close-Grip Front Lat Pulldown', 'cable'], ['V-Bar Pulldown', 'cable'],
    ['Pullups', 'pullupBar'], ['Chin-Up', 'pullupBar'], ['Assisted Pull-Up (Machine)', 'machine'],
  ],
  [
    ['Seated Cable Rows', 'cable'], ['Bent Over Two-Dumbbell Row', 'dumbbell'],
    ['Bent Over Barbell Row', 'barbell'], ['One-Arm Dumbbell Row', 'dumbbell', 'bench'],
  ],
  [
    ['Leg Press', 'machine'], ['Narrow Stance Leg Press', 'machine'], ['Smith Machine Leg Press', 'machine'],
    ['Goblet Squat', 'dumbbell'], ['Barbell Squat', 'barbell', 'rack'], ['Bodyweight Squat', 'bodyweight'],
    ['Dumbbell Lunges', 'dumbbell'], ['Front Barbell Squat', 'barbell', 'rack'],
  ],
  [
    ['Machine Shoulder (Military) Press', 'machine'], ['Standing Military Press', 'barbell'],
    ['Standing Dumbbell Press', 'dumbbell'], ['Dumbbell Shoulder Press', 'dumbbell', 'bench'],
    ['Shoulder Press - With Bands', 'band'],
  ],
  [['Lying Leg Curls', 'machine'], ['Seated Leg Curl', 'machine'], ['Ball Leg Curl', 'ball']],
  [['Triceps Pushdown', 'cable'], ['Triceps Pushdown - Rope Attachment', 'cable'],
    ['Standing Dumbbell Triceps Extension', 'dumbbell'], ['Body Tricep Press', 'bench']],
  [['Barbell Curl', 'barbell'], ['Dumbbell Bicep Curl', 'dumbbell'], ['Hammer Curls', 'dumbbell'], ['Overhead Cable Curl', 'cable']],
  [['Barbell Hip Thrust', 'barbell', 'bench'], ['Barbell Glute Bridge', 'barbell'], ['Butt Lift (Bridge)', 'bodyweight']],
  [['Butterfly', 'machine'], ['Cable Crossover', 'cable'], ['Incline Dumbbell Flyes', 'dumbbell', 'bench']],
  [['Leg Extensions', 'machine'], ['Single-Leg Leg Extension', 'machine'], ['Goblet Squat', 'dumbbell'], ['Bodyweight Squat', 'bodyweight']],
  [['Barbell Deadlift', 'barbell'], ['Romanian Deadlift', 'barbell'], ['One-Arm Kettlebell Deadlift', 'kettlebell']],
  [['Seated Calf Raise', 'machine'], ['Standing Calf Raises', 'machine'], ['Standing Barbell Calf Raise', 'barbell']],
];
const catalogueByName = new Map(defaultExerciseCatalogue.map(exercise => [exercise.name, exercise]));
const movementGroups = groups.map(group => group.flatMap(([name, ...equipment]) => {
  const exercise = catalogueByName.get(name);
  return exercise ? [{ exercise, equipment }] : [];
}));
const equipmentById = new Map(movementGroups.flat().map(({ exercise, equipment }) => [exercise.id, equipment]));

const kgPerLb = 0.45359237;
const convert = (weight: NonNullable<Metrics['weight']>, unit: Unit) => weight.unit === unit ? weight.value :
  unit === 'kg' ? weight.value * kgPerLb : weight.value / kgPerLb;
const increments: Partial<Record<Equipment, readonly [kg: number, lb: number]>> = {
  barbell: [2.5, 5], dumbbell: [2, 5], machine: [2.5, 5], cable: [2.5, 5], kettlebell: [2, 5],
};
export type CoachHistory = ReturnType<typeof buildCoachHistory>;
type Performance = Metrics & { rir?: number };
type PerformanceSession = { time: number; metrics: Performance[] };

export function buildCoachHistory(events: readonly WorkoutEvent[], currentStreamId?: string) {
  const streams = new Map<string, WorkoutEvent[]>();
  for (const event of events) {
    if (event.stream_id === currentStreamId) continue;
    const stream = streams.get(event.stream_id);
    if (stream) stream.push(event);
    else streams.set(event.stream_id, [event]);
  }
  const performances = new Map<string, PerformanceSession[]>();
  for (const [streamId, stream] of streams) {
    const state = replay(stream, streamId);
    if (!state || state.archived || state.workout.status === 'abandoned') continue;
    const exerciseByBlock = new Map(state.blocks.map(block => [block.id, block.exercise_id]));
    const performed = new Map<string, PerformanceSession>();
    for (const { record } of state.sets) {
      if (record.status !== 'completed' || record.set_type !== 'working') continue;
      const exercise = exerciseByBlock.get(record.block_id);
      const metrics = metricsFor(record);
      if (!exercise || !Number.isInteger(metrics.reps) || metrics.reps < 1) continue;
      const entry = performed.get(exercise) ?? { time: Date.parse(state.workout.started_at), metrics: [] };
      const time = Date.parse(record.performed_at ?? '');
      if (Number.isFinite(time)) entry.time = Math.max(entry.time, time);
      const rir = record.actual.find(item => item.code === 'rir')?.value;
      const rpe = record.actual.find(item => item.code === 'rpe')?.value;
      entry.metrics.push({ ...metrics, rir: rir !== undefined && rir >= 0 && rir <= 4 ? rir :
        rpe === undefined ? undefined : rpeToRir(rpe) });
      performed.set(exercise, entry);
    }
    for (const [id, entry] of performed) {
      const sessions = performances.get(id) ?? [];
      sessions.push(entry);
      performances.set(id, sessions);
    }
  }
  for (const sessions of performances.values()) sessions.sort((a, b) => b.time - a.time);
  return performances;
}

type TargetExercise = Pick<Exercise, 'id' | 'name' | 'category' | 'repBased'>;

export function coachTarget(exercise: TargetExercise, history: CoachHistory, unit: Unit): Metrics | undefined {
  const [latest, previous] = history.get(exercise.id) ?? [];
  const sets = latest?.metrics;
  if (!sets?.length || exercise.repBased === false || exercise.category !== 'strength') return undefined;
  const first = sets[0];
  const equipment = equipmentById.get(exercise.id)?.[0] ??
    (/\b(?:dumbbell|barbell|machine|cable|kettlebell)\b/i.exec(exercise.name)?.[0].toLowerCase() as Equipment | undefined);
  const step = equipment && increments[equipment]?.[first.weight?.unit === 'kg' ? 0 : 1];
  const weight = first.weight && sets.every(set => set.weight && set.weight.value > 0)
    ? Math.min(...sets.map(set => convert(set.weight!, first.weight!.unit))) : undefined;
  const minReps = Math.min(...sets.map(set => set.reps));
  const sameLoad = weight !== undefined && sets.every(set => Math.abs(convert(set.weight!, first.weight!.unit) - weight) < 0.01);
  const adjustable = weight !== undefined && sameLoad && step && !/\bassisted\b/i.test(exercise.name);
  const increased = adjustable && minReps >= 12 ? progressiveLoad(weight, step) : undefined;
  const missedAgain = adjustable && minReps < 8 && previous?.metrics.some(set => set.reps < 8 && set.weight &&
    Math.abs(convert(set.weight, first.weight!.unit) - weight) < 0.01);
  const reduced = missedAgain && step <= weight * 0.10 ? weight - Math.max(step, Math.floor(weight * 0.075 / step) * step) : undefined;
  const next = increased ?? reduced ?? weight;
  return {
    reps: increased !== undefined || reduced !== undefined ? 8 : weight === undefined ? minReps + 1 : Math.min(12, minReps + 1),
    ...(next !== undefined && { weight: { value: convert({ value: next, unit: first.weight!.unit }, unit), unit } }),
  };
}

export type WorkingWeight = { weight: Weight; rir: number };

export function parseWorkingWeight(text: string, unit: Unit, hasLastSet = false): WorkingWeight | undefined {
  const match = /^(?:any chance (?:we|you|i) (?:can|could|would) |(?:can|could|would) (?:we|you|i) |please |i(?:'m| am) |let's )?(mov(?:e|ing) up|go(?:ing)? up|switch(?:ing)?|(?:set|change|update)(?: (?:the |my )?(?:working )?(?:weight|load))?|(?:bump(?: up)?|raise|up|drop|lower) (?:the |my )?(?:working )?(?:weight|load)) to (.+?)\s*[.!?]*$/i.exec(text.trim());
  if (!match) return undefined;
  if (hasLastSet && /^(?:change|update)\b/i.test(match[1]) && !/\b(?:working|load)\b/i.test(match[1])) return undefined;
  const effort = /\s+(?:at|with)\s+(rpe|rir)\s*(\d+(?:\.\d+)?)$/i.exec(match[2]);
  const rir = effort ? effort[1].toLowerCase() === 'rpe' ? rpeToRir(Number(effort[2])) : Number(effort[2]) : 2;
  if (rir === undefined || rir < 0 || rir > 4) return undefined;
  const input = (effort ? match[2].slice(0, effort.index) : match[2])
    .replace(/\s+(?:on the stack|on the machine|on the bar)$/i, '');
  const weight = parseWeightQuantity(input, unit);
  return weight ? { weight, rir } : undefined;
}

function recentOneRepMax(exercise: TargetExercise, history: CoachHistory, unit: Unit) {
  const sets = history.get(exercise.id) ?? [];
  const estimates = exercise.category === 'strength' && exercise.repBased !== false && !/\bassisted\b/i.test(exercise.name)
    ? sets.map(session => session.metrics.flatMap(set => {
      const estimate = set.weight && estimatedOneRepMax(convert(set.weight, unit), set.reps, set.rir);
      return estimate === undefined ? [] : [estimate];
    })).find(session => session.length) : undefined;
  return estimates ? Math.max(...estimates) : undefined;
}

export function workingWeightTooHigh(exercise: TargetExercise, request: WorkingWeight, history: CoachHistory) {
  const value = convert(request.weight, 'kg');
  const estimate = recentOneRepMax(exercise, history, 'kg');
  return value > 1000 || (estimate !== undefined && value > estimate * 1.25);
}

export function workingWeightText(exercise: TargetExercise, request: WorkingWeight, history: CoachHistory, unit: Unit) {
  const value = convert(request.weight, unit);
  const label = `${Number(value.toFixed(2))} ${unit}`;
  const estimate = recentOneRepMax(exercise, history, unit);
  if (estimate === undefined) return `Working weight: ${label}. No comparable sets yet; start with comfortable reps.`;
  const reps = repsAtLoad(value, estimate, request.rir);
  if (reps === undefined || reps < 3) return `Working weight: ${label}. Try a lighter load for at least 3 controlled reps.`;
  return `Working weight: ${label}. Aim for ${reps} reps with about ${request.rir} in reserve.`;
}

export function coachTargetText(exercise: TargetExercise, history: CoachHistory, unit: Unit) {
  if (exercise.repBased === false || exercise.category !== 'strength') return '';
  const target = coachTarget(exercise, history, unit);
  if (!target) return equipmentById.get(exercise.id)?.includes('bodyweight')
    ? 'No previous sets. Start with comfortable reps.'
    : 'No previous sets. Start light and log your first set.';
  return `Aim for ${target.weight ? `${Number(target.weight.value.toFixed(2))} ${unit} × ` : ''}${target.reps} reps.`;
}

const phrase = (value: string) => value.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const onlyEquipment = new RegExp(`^(?:${Object.values(equipmentTerms).join('|')})$`);
const named = defaultExerciseCatalogue.flatMap(exercise =>
  [exercise.name, ...exercise.aliases].map(name => ({ exercise, name: phrase(name) })))
  .sort((a, b) => b.name.length - a.name.length);
const availableCue = /\b(?:free|available|open|only|(?:i|we) (?:have|got|can use)|(?:ive|weve) (?:got|only))\b/;
const busyCue = /\b(?:busy|taken|occupied|in use|unavailable|not (?:free|available|open)|no access)\b/;
const alternativeCue = /\b(?:alternatives?|instead|substitutes?|what else|replacement)\b/;
const equipmentStatus = /\b(?:(?:is|are|was|were) (?:not )?(?:free|available|open|busy|taken|occupied|in use|unavailable)|(?:free|available|open) (?:is|are|was|were))\b/;
const equipmentReport = /^(?:(?:i|we) (?:only )?(?:have|got|can use)|(?:ive|weve) (?:got|only))\b/;
const equipmentExclusion = /\b(?:no|without) (?:a |an |the |any )?/;

function equipmentClauses(text: string): string[] {
  return text.toLowerCase().split(/\b(?:but|however)\b|[.!?;]|,\s*(?=(?:i |we |only ))/)
    .map(phrase).filter(Boolean).flatMap(clause => {
      const [first, ...parts] = clause.split(/ and /);
      let current = first;
      const clauses: string[] = [];
      for (const [i, next] of parts.entries()) {
        const hasStatus = busyCue.test(current) || equipmentStatus.test(current) || equipmentExclusion.test(current);
        if (equipmentReport.test(next) ||
          (hasStatus && equipmentStatus.test(parts.slice(i).join(' and '))) ||
          (equipmentReport.test(current) && equipmentStatus.test(next))) {
          clauses.push(current);
          current = next;
        } else {
          current += ` and ${next}`;
        }
      }
      return [...clauses, current];
    });
}

export function coachRequest(
  text: string, active: Block | undefined, priorFocus: Exercise | undefined, history: CoachHistory, unit: Unit,
): { reply: string; focus?: Exercise } | undefined {
  const query = phrase(text);
  const equipment = (clause: string) => (Object.keys(equipmentTerms) as Equipment[])
    .filter(key => new RegExp(`\\b(?:${equipmentTerms[key]})\\b`).test(clause));
  const excluded = (clause: string) => (Object.keys(equipmentTerms) as Equipment[]).filter(key =>
    new RegExp(`\\b(?:no|without) (?:a |an |the |any )?(?:${equipmentTerms[key]})\\b`).test(clause));
  const clauses = equipmentClauses(text);
  const names = (clause: string, specific = false) => named.find(({ name }) =>
    (!specific || !onlyEquipment.test(name)) && ` ${clause} `.includes(` ${name} `))?.exercise;
  const busy = clauses.filter(clause => busyCue.test(clause) && !/\bnot (?:busy|taken|occupied|in use)\b/.test(clause));
  const open = clauses.filter(clause => !busyCue.test(clause) && availableCue.test(clause) &&
    (equipment(clause).some(gear => !excluded(clause).includes(gear)) || names(clause)));
  const unavailable = clauses.flatMap(excluded);
  if (!busy.length && !open.length && !unavailable.length && !alternativeCue.test(query)) return undefined;
  const command = parseCommandResult({ text }, defaultExerciseCatalogue, unit);
  if (command && ('options' in command || 'multipleSets' in command || command.intent.kind === 'log')) return undefined;
  const activeExercise = defaultExerciseCatalogue.find(exercise => exercise.id === active?.exercise_id);
  const focus = busy.map(clause => names(clause, true)).find(Boolean) ?? (alternativeCue.test(query) ? names(query) : undefined) ??
    priorFocus ?? activeExercise ?? busy.map(clause => names(clause)).find(Boolean);
  if (!focus) return { reply: 'Which exercise do you need an alternative for?' };
  const free = new Set(open.flatMap(equipment));
  const freeExercises = new Set(open.flatMap(clause => {
    const exercise = names(clause, true);
    return exercise ? [exercise.id] : [];
  }));
  const blocked = new Set(busy.flatMap(clause => {
    const gear = equipment(clause);
    const known = equipmentById.get((names(clause) ?? focus).id);
    if (gear.includes('machine') && known?.includes('cable')) return [...gear, 'cable' as const];
    return gear.length ? gear : known ?? [];
  }));
  for (const gear of unavailable) blocked.add(gear);
  const candidates = new Map<string, Exercise>();
  for (const group of movementGroups) {
    if (!group.some(entry => entry.exercise.id === focus.id)) continue;
    for (const { exercise, equipment: needed } of group) {
      if (exercise.id === focus.id || needed.some(gear => blocked.has(gear))) continue;
      if (open.length && !freeExercises.has(exercise.id) && !needed.every(gear => free.has(gear))) continue;
      candidates.set(exercise.id, exercise);
    }
  }
  const options = [...candidates.values()].sort((a, b) => Number(history.has(b.id)) - Number(history.has(a.id))).slice(0, 2);
  return {
    focus,
    reply: options.length ? `Instead of ${focus.name}, try ${options.map(exercise => {
      const target = history.has(exercise.id) ? coachTargetText(exercise, history, unit) : '';
      return target ? `${exercise.name}: ${target}` : `${exercise.name}.`;
    }).join(' Or ')}` : `I don’t have a matching alternative for ${focus.name}${open.length ? ' with that equipment' : ''}.${open.length ? '' : ' What equipment is free?'}`,
  };
}
