import type { Exercise } from './voice.ts';
import { currentWorkout, eventOrder, measurements, replay, type EventBody, type Operation, type RoutineSnapshot,
  type SetRecord, type Source, type WorkoutEvent, type WorkoutStore } from './workout.ts';

export type PlanExercise = { exercise: Exercise; sets: number; reps?: number; maxReps?: number; failure?: boolean; restSeconds?: number };
export type PlanDay = { name: string; exercises: PlanExercise[]; routineId?: string };
export type WorkoutPlan = { name: string; days: PlanDay[] };
export type SavedPlan = { id: string; name: string; days: (RoutineSnapshot & { dayName: string })[] };
type PlanDayInfo = { planId: string; planName: string; day: number; dayName: string };
const header = 'spotr-plan-day-v1:';
const command = (operations: Operation[], source: Source): EventBody =>
  ({ event_type: 'command', target_event_id: null, payload: { source, operations } });

export async function savePlan(store: WorkoutStore, plan: WorkoutPlan, uuid: () => string, source: Source, prior?: SavedPlan,
  expectedEventCount?: number) {
  if (!plan.name.trim() || !plan.days.length || plan.days.length > 7) throw new Error('Name the routine and include 1–7 days.');
  for (const day of plan.days) {
    if (!day.name.trim() || !day.exercises.length) throw new Error('Name each day and add at least one exercise.');
    if (new Set(day.exercises.map(item => item.exercise.id)).size !== day.exercises.length) {
      throw new Error('Each exercise can appear once per day. Add sets to the existing exercise instead.');
    }
    for (const { sets, reps, maxReps, failure, restSeconds } of day.exercises) {
      if (!Number.isInteger(sets) || sets < 1 || sets > 20) throw new Error('Enter 1–20 sets for each exercise.');
      if (failure ? reps !== undefined || maxReps !== undefined : !validReps(reps) ||
          (maxReps !== undefined && (!validReps(maxReps) || maxReps < reps))) {
        throw new Error('Enter 1–100 reps, an ascending rep range, or choose failure.');
      }
      if (restSeconds !== undefined && (!Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 3600)) {
        throw new Error('Rest must be 0–3600 seconds.');
      }
    }
  }
  const planId = prior?.id ?? uuid();
  const remaining = new Map(prior?.days.map(day => [day.routine_id, day]));
  const entries = plan.days.map((day, index) => {
    const existing = day.routineId ? remaining.get(day.routineId) : undefined;
    if (day.routineId && !existing) throw new Error('This routine has changed. Reopen it before saving.');
    if (existing) remaining.delete(existing.routine_id);
    const notes = header + JSON.stringify({ planId, planName: plan.name, day: index, dayName: day.name } satisfies PlanDayInfo);
    const operations: Operation[] = [{ op: existing ? 'routine.update' : 'routine.create',
      name: `${plan.name} · ${day.name}`, notes }];
    for (const set of existing?.sets ?? []) operations.push({ op: 'entity.remove', entity_type: 'set', entity_id: set.id });
    for (const block of existing?.blocks ?? []) operations.push({ op: 'entity.remove', entity_type: 'block', entity_id: block.id });
    let setPosition = 0;
    day.exercises.forEach(({ exercise, sets, reps, maxReps, failure, restSeconds }, position) => {
      const blockId = uuid();
      operations.push({ op: 'block.put', block: { id: blockId, exercise_id: exercise.id, exercise_name: exercise.name,
        category: exercise.category, position, group_id: null, notes: '', restSeconds: restSeconds || undefined } });
      const targets = reps === undefined ? [] : measurements({ reps });
      if (reps !== undefined && maxReps !== undefined && maxReps > reps) {
        targets.push({ ...targets[0], value: maxReps });
      }
      for (let n = 0; n < sets; n++) {
        operations.push({ op: 'set.put', corrects_event_id: null, set: {
          id: uuid(), block_id: blockId, position: setPosition++, status: 'planned', set_type: failure ? 'failure' : 'working',
          targets, actual: [], performed_at: null, review_state: 'unreviewed', notes: '',
        } });
      }
    });
    return { streamId: existing?.routine_id ?? uuid(), body: command(operations, source) };
  });
  for (const streamId of remaining.keys()) entries.push({ streamId, body: command([{ op: 'stream.archive' }], source) });
  return store.appendBatch(entries, expectedEventCount);
}

const validReps = (reps: number | undefined): reps is number =>
  reps !== undefined && Number.isInteger(reps) && reps >= 1 && reps <= 100;

export function plannedReps(set: SetRecord) {
  if (set.set_type === 'failure') return 'Failure';
  const { reps, maxReps } = repTargets(set);
  return maxReps !== undefined ? `${reps}–${maxReps}` : reps?.toString() ?? '—';
}

function repTargets(set: SetRecord | undefined) {
  const [lower, upper] = set?.targets.filter(target => target.code === 'reps') ?? [];
  return { reps: lower?.value, maxReps: upper?.value ?? set?.targets.find(target => target.code === 'reps_max')?.value };
}

export function editablePlan(plan: SavedPlan, catalogue: readonly Exercise[]): WorkoutPlan {
  return { name: plan.name, days: plan.days.map(day => ({
    name: day.dayName, routineId: day.routine_id, exercises: day.blocks.map(block => {
      const sets = day.sets.filter(set => set.block_id === block.id);
      const set = sets[0];
      return {
        exercise: catalogue.find(item => item.id === block.exercise_id) ??
          { id: block.exercise_id, name: block.exercise_name, category: block.category, aliases: [] },
        sets: sets.length, ...repTargets(set),
        failure: set?.set_type === 'failure', restSeconds: block.restSeconds,
      };
    }),
  })) };
}
function dayInfo(notes: string): PlanDayInfo | null {
  if (!notes.startsWith(header)) return null;
  try {
    const info = JSON.parse(notes.slice(header.length));
    return info && typeof info.planId === 'string' && typeof info.planName === 'string' &&
      Number.isInteger(info.day) && info.day >= 0 && info.day < 7 && typeof info.dayName === 'string' ? info : null;
  } catch { return null; }
}

export function savedPlans(events: readonly WorkoutEvent[]): SavedPlan[] {
  const days = new Map<string, { planId: string; planName: string; day: SavedPlan['days'][number] & { index: number } }>();
  const plans = new Map<string, { id: string; name: string; days: (SavedPlan['days'][number] & { index: number })[] }>();
  for (const event of [...events].sort(eventOrder)) {
    if (event.event_type !== 'command' || event.payload.source === 'import') continue;
    if (event.payload.operations.some(op => op.op === 'stream.archive')) days.delete(event.stream_id);
    const create = event.payload.operations.find(op => op.op === 'routine.create' || op.op === 'routine.update');
    const info = create && 'notes' in create && dayInfo(create.notes);
    if (!create || !('name' in create) || !info) continue;
    days.delete(event.stream_id);
    days.set(event.stream_id, { planId: info.planId, planName: info.planName, day: {
      index: info.day, dayName: info.dayName, routine_id: event.stream_id, at_event_id: event.id,
      name: create.name, notes: create.notes,
      groups: event.payload.operations.flatMap(op => op.op === 'group.put' ? [op.group] : []),
      blocks: event.payload.operations.flatMap(op => op.op === 'block.put' ? [op.block] : []),
      sets: event.payload.operations.flatMap(op => op.op === 'set.put' ? [op.set] : []),
    } });
  }
  for (const { planId, planName, day } of days.values()) {
    const plan = plans.get(planId) ?? { id: planId, name: planName, days: [] };
    plan.days.push(day);
    plans.set(planId, plan);
  }
  return [...plans.values()].reverse().map(plan => ({
    ...plan, days: plan.days.sort((a, b) => a.index - b.index).map(({ index, ...day }) => day),
  }));
}

export function nextPlanDay(plan: SavedPlan, events: readonly WorkoutEvent[]) {
  const ordered = [...events].sort(eventOrder).reverse();
  const streams = new Set(ordered.flatMap(event => event.event_type === 'command' &&
    event.payload.operations.some(op => op.op === 'workout.create') ? [event.stream_id] : []));
  for (const streamId of streams) {
    const state = replay(events, streamId);
    if (!state || state.archived || state.workout.status !== 'completed') continue;
    const last = plan.days.findIndex(day => day.routine_id === state.routineId);
    if (last >= 0) return (last + 1) % plan.days.length;
  }
  return 0;
}

export async function startPlanDay(store: WorkoutStore, events: readonly WorkoutEvent[],
  day: SavedPlan['days'][number], clock: { uuid: () => string; now: string; timezone: string }) {
  const current = currentWorkout(events);
  // A workout started with nothing in it yet (e.g. "Hey Siri, start a Spotr workout") is
  // replaced by the plan day the user then names.
  if (current && (current.blocks.length || current.routineId)) {
    throw new Error('Finish the active workout before starting a plan day.');
  }
  if (current) await store.append(current.streamId, command([{ op: 'stream.archive' }], 'template'));
  const { dayName, ...snapshot } = day;
  const operations: Operation[] = [{ op: 'workout.create', name: day.name, notes: '', started_at: clock.now,
    timezone: clock.timezone, routine_snapshot: snapshot }];
  const groupIds = new Map(day.groups.map(group => [group.id, clock.uuid()]));
  const blockIds = new Map(day.blocks.map(block => [block.id, clock.uuid()]));
  for (const group of day.groups) operations.push({ op: 'group.put', group: { ...group, id: groupIds.get(group.id)! } });
  for (const block of day.blocks) operations.push({ op: 'block.put', block: {
    ...block, id: blockIds.get(block.id)!, group_id: groupIds.get(block.group_id ?? '') ?? null,
  } });
  for (const set of day.sets) operations.push({ op: 'set.put', corrects_event_id: null,
    set: { ...set, id: clock.uuid(), block_id: blockIds.get(set.block_id)! } satisfies SetRecord });
  return store.append(clock.uuid(), command(operations, 'template'));
}

const ordinals = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const nextDay = /\b(?:usual|whats next|next one|next day|next workout|up next|todays?|the plan|my plan|planned|routine|scheduled|whatever|you (?:pick|choose|decide))\b/;
const dayWords = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Which day of a saved plan an answer to "What are we training today?" names, as an index:
 * a day name ("push", "legs day"), a number ("day two"), or "the usual" / "next" for the
 * plan's next day. Null when it names none of them.
 */
export function planDayChoice(raw: string, plan: SavedPlan, events: readonly WorkoutEvent[]) {
  const text = ` ${dayWords(raw)} `;
  const number = /\bday (\d|one|two|three|four|five|six|seven)\b/.exec(text)?.[1];
  if (number) {
    const index = /\d/.test(number) ? Number(number) - 1 : ordinals.indexOf(number);
    return index >= 0 && index < plan.days.length ? index : null;
  }
  let best = -1;
  let longest = 0;
  for (const [index, day] of plan.days.entries()) {
    const full = dayWords(day.dayName);
    for (const name of [full, full.replace(/\s+(?:day|session|workout)$/, '')]) {
      if (name.length > longest && text.includes(` ${name} `)) { best = index; longest = name.length; }
    }
  }
  if (best >= 0) return best;
  return nextDay.test(text) ? nextPlanDay(plan, events) : null;
}

/** Renames the active workout, e.g. to the training focus said in reply to the greeting. */
export async function renameWorkout(store: WorkoutStore, events: readonly WorkoutEvent[], name: string, source: Source) {
  const state = currentWorkout(events);
  if (!state) throw new Error('There is no active workout to rename.');
  const { notes, started_at, timezone, ended_at, status } = state.workout;
  return store.append(state.streamId, command([{ op: 'workout.update', name, notes, started_at, timezone,
    ended_at, status }], source), events.length);
}

/** Discards the active workout: archived, so it can be restored, and no longer active. */
export async function discardWorkout(store: WorkoutStore, events: readonly WorkoutEvent[], source: Source) {
  const state = currentWorkout(events);
  if (!state) throw new Error('There is no active workout to discard.');
  return store.append(state.streamId, command([{ op: 'stream.archive' }], source), events.length);
}

/**
 * Brings back the most recently removed (archived) workout. An empty workout started since
 * is archived in its place; one with sets in it is left alone and nothing is restored.
 */
export async function restoreWorkout(store: WorkoutStore, events: readonly WorkoutEvent[], source: Source) {
  const ordered = [...events].sort(eventOrder).reverse();
  const archived = [...new Set(ordered.map(event => event.stream_id))]
    .map(stream => replay(events, stream))
    .find(state => state?.archived && state.workout.status === 'active');
  if (!archived) return null;
  const current = currentWorkout(events);
  if (current && (current.blocks.length || current.sets.length)) return null;
  let count = events.length;
  if (current) { await store.append(current.streamId, command([{ op: 'stream.archive' }], source), count); count++; }
  return store.append(archived.streamId, command([{ op: 'stream.restore' }], source), count);
}

/** Removes one exercise (every visit to it, with its sets) from the active workout. */
export async function removeExercise(store: WorkoutStore, events: readonly WorkoutEvent[], exerciseId: string, source: Source) {
  const state = currentWorkout(events);
  const blocks = state?.blocks.filter(block => block.exercise_id === exerciseId) ?? [];
  if (!state || !blocks.length) return null;
  return store.append(state.streamId, command(blocks.map(block =>
    ({ op: 'entity.remove', entity_type: 'block', entity_id: block.id } as const)), source), events.length);
}

const focusWords = /\b(full body|upper body|lower body|push|pull|legs?|upper|lower|chest|back|arms?|shoulders?|glutes?|core|abs|cardio)\b/;

/** The training focus in a free reply like "we're doing push please" → "Push", or null. */
export function trainingFocus(raw: string) {
  // "pool" and "poll" are how the iPhone heard "pull" in testing.
  const focus = focusWords.exec(dayWords(raw).replace(/\b(?:pool|poll)\b/g, 'pull'))?.[1];
  if (!focus) return null;
  const name = focus === 'leg' ? 'legs' : focus === 'arm' ? 'arms' : focus;
  return name.replace(/\b[a-z]/g, letter => letter.toUpperCase());
}

export async function finishWorkout(store: WorkoutStore, events: readonly WorkoutEvent[], now: string, source: Source,
  expectedStreamId?: string) {
  const state = currentWorkout(events);
  if (!state) throw new Error('There is no active workout to finish.');
  if (expectedStreamId !== undefined && state.streamId !== expectedStreamId) {
    throw new Error('The active workout changed. Try again.');
  }
  const { name, notes, started_at, timezone } = state.workout;
  return store.append(state.streamId, command([{ op: 'workout.update', name, notes, started_at, timezone,
    ended_at: now, status: 'completed' }], source), events.length);
}
