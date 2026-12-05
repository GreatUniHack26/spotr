import type { Exercise } from './voice.ts';
import { currentWorkout, eventOrder, measurements, replay, type EventBody, type Operation, type RoutineSnapshot,
  type SetRecord, type Source, type WorkoutEvent, type WorkoutStore } from './workout.ts';

export type PlanExercise = { exercise: Exercise; sets: number; reps: number };
export type PlanDay = { name: string; exercises: PlanExercise[] };
export type WorkoutPlan = { name: string; days: PlanDay[] };
export type SavedPlan = { id: string; name: string; days: (RoutineSnapshot & { dayName: string })[] };
type PlanDayInfo = { planId: string; planName: string; day: number; dayName: string };
const header = 'spotr-plan-day-v1:';
const command = (operations: Operation[], source: Source): EventBody =>
  ({ event_type: 'command', target_event_id: null, payload: { source, operations } });

export async function savePlan(store: WorkoutStore, plan: WorkoutPlan, uuid: () => string, source: Source) {
  if (!plan.name.trim() || !plan.days.length || plan.days.length > 7 || plan.days.some(day =>
    !day.name.trim() || !day.exercises.length || day.exercises.some(({ sets, reps }) =>
      !Number.isInteger(sets) || sets < 1 || sets > 20 || !Number.isInteger(reps) || reps < 1 || reps > 100))) {
    throw new Error('Each day needs an exercise with a target of 1–20 sets and 1–100 reps.');
  }
  const planId = uuid();
  return store.appendBatch(plan.days.map((day, index) => {
    const notes = header + JSON.stringify({ planId, planName: plan.name, day: index, dayName: day.name } satisfies PlanDayInfo);
    const operations: Operation[] = [{ op: 'routine.create', name: `${plan.name} · ${day.name}`, notes }];
    let setPosition = 0;
    day.exercises.forEach(({ exercise, sets, reps }, position) => {
      const blockId = uuid();
      operations.push({ op: 'block.put', block: { id: blockId, exercise_id: exercise.id, exercise_name: exercise.name,
        category: exercise.category, position, group_id: null, notes: '' } });
      for (let n = 0; n < sets; n++) {
        operations.push({ op: 'set.put', corrects_event_id: null, set: {
          id: uuid(), block_id: blockId, position: setPosition++, status: 'planned', set_type: 'working',
          targets: measurements({ reps }), actual: [], performed_at: null, review_state: 'unreviewed', notes: '',
        } });
      }
    });
    return { streamId: uuid(), body: command(operations, source) };
  }));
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
  const plans = new Map<string, { id: string; name: string; days: (SavedPlan['days'][number] & { index: number })[] }>();
  for (const event of [...events].sort(eventOrder)) {
    if (event.event_type !== 'command' || event.payload.source === 'import') continue;
    const create = event.payload.operations.find(op => op.op === 'routine.create');
    const info = create && 'notes' in create && dayInfo(create.notes);
    if (!create || !('name' in create) || !info) continue;
    const plan = plans.get(info.planId) ?? { id: info.planId, name: info.planName, days: [] };
    plan.days.push({ index: info.day, dayName: info.dayName, routine_id: event.stream_id, at_event_id: event.id,
      name: create.name, notes: create.notes,
      groups: event.payload.operations.flatMap(op => op.op === 'group.put' ? [op.group] : []),
      blocks: event.payload.operations.flatMap(op => op.op === 'block.put' ? [op.block] : []),
      sets: event.payload.operations.flatMap(op => op.op === 'set.put' ? [op.set] : []),
    });
    plans.set(info.planId, plan);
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
