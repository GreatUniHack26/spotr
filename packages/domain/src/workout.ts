import type { Exercise, Intent, Metrics } from './voice.ts';

export type Measurement = { measurement_id: string; code: string; label: string; dimension: string; value: number; unit: string };
export type Group = { id: string; label: string; kind: 'superset' | 'circuit'; position: number; rest_seconds: number };
export type Block = {
  id: string; exercise_id: string; exercise_name: string; category: Exercise['category'];
  position: number; group_id: string | null; notes: string; restSeconds?: number;
};
export type SetRecord = {
  id: string; block_id: string; position: number; set_type: 'warmup' | 'working' | 'failure' | 'dropset' | 'other';
  status: 'planned' | 'completed' | 'skipped'; targets: Measurement[]; actual: Measurement[];
  review_state: 'unreviewed' | 'check_me' | 'confirmed'; performed_at: string | null; notes: string;
};
export type RoutineSnapshot = { routine_id: string; at_event_id: string; name: string; notes: string; groups: Group[]; blocks: Block[]; sets: SetRecord[] };
type Workout = { name: string; notes: string; started_at: string; timezone: string };
type Timer = {
  id: string; block_id: string | null; set_id: string | null; started_at: string;
  duration_seconds: number; status: 'running' | 'cancelled' | 'completed'; ended_at: string | null;
};
export type Operation =
  | ({ op: 'workout.create'; routine_snapshot: RoutineSnapshot | null } & Workout)
  | ({ op: 'workout.update'; ended_at: string | null; status: 'active' | 'completed' | 'abandoned' } & Workout)
  | { op: 'routine.create' | 'routine.update'; name: string; notes: string }
  | { op: 'group.put'; group: Group }
  | { op: 'block.put'; block: Block }
  | { op: 'set.put'; set: SetRecord; corrects_event_id: string | null }
  | { op: 'timer.put'; timer: Timer }
  | { op: 'entity.remove'; entity_type: 'group' | 'block' | 'set' | 'timer'; entity_id: string }
  | { op: 'stream.archive' | 'stream.restore' };
export type Source = 'manual' | 'voice' | 'template' | 'import';
export type EventBody =
  | { event_type: 'command'; target_event_id: null; payload: { source: Source; operations: Operation[] } }
  | { event_type: 'undo' | 'restore'; target_event_id: string; payload: Record<string, never> };
export type WorkoutEvent = EventBody & {
  id: string; owner_id: string; stream_id: string; device_id: string;
  device_sequence: number; lamport: number; schema_version: 1; occurred_at: string;
};
export interface WorkoutStore {
  listEvents(): Promise<WorkoutEvent[]>;
  /** If provided, reject atomically unless the append-only event count is unchanged. */
  append(streamId: string, body: EventBody, expectedEventCount?: number): Promise<WorkoutEvent>;
  /** If provided, reject atomically unless the append-only event count is unchanged. */
  appendBatch(entries: readonly { streamId: string; body: EventBody }[], expectedEventCount?: number): Promise<WorkoutEvent[]>;
}
export interface WorkoutCommands {
  project(events: readonly WorkoutEvent[]): Projection | null;
  execute(intent: Intent, state: Projection | null, source: Source, review: SetRecord['review_state']): Promise<WorkoutEvent>;
}

type ProjectedSet = { record: SetRecord; eventId: string; deviceId: string };
export type Projection = {
  streamId: string;
  workout: Workout & { status: 'active' | 'completed' | 'abandoned'; ended_at: string | null };
  routineId?: string;
  routineSnapshot?: RoutineSnapshot;
  routineBlockIds: ReadonlySet<string>;
  latestRestBlockByExercise: ReadonlyMap<string, Block>;
  archived: boolean;
  groups: Group[];
  blocks: Block[];
  sets: ProjectedSet[];
  timers: Timer[];
  lastCommandId: string | undefined;
  lastSetEventId: string | undefined;
  lastSetRemovalId?: string;
  activeBlock: Block | undefined;
  nextExercise: Block | undefined;
};
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const eventOrder = (a: WorkoutEvent, b: WorkoutEvent) => a.lamport - b.lamport ||
  compare(a.device_id, b.device_id) || a.device_sequence - b.device_sequence || compare(a.id, b.id);
const positionOrder = (a: { position: number; id: string }, b: typeof a) => a.position - b.position || compare(a.id, b.id);

export function replay(events: readonly WorkoutEvent[], streamId: string): Projection | null {
  const ordered = events.filter(event => event.stream_id === streamId).sort(eventOrder);
  const enabled = new Map<string, boolean>();
  const setupSets = new Map<string, Set<string>>();
  for (const event of ordered) {
    if (event.event_type !== 'command') {
      enabled.set(event.target_event_id, event.event_type === 'restore');
    } else if (event.payload.operations.some(op => op.op === 'workout.create' || op.op === 'block.put')) {
      for (const op of event.payload.operations) {
        if (op.op !== 'set.put') continue;
        const writers = setupSets.get(op.set.id) ?? new Set<string>();
        writers.add(event.id);
        setupSets.set(op.set.id, writers);
      }
    }
  }
  const groups = new Map<string, Group>();
  const blocks = new Map<string, Block>();
  const sets = new Map<string, ProjectedSet>();
  const restOrder = new Map<string, number>();
  const logOrder = new Map<string, number>();
  const plannedAtStart = new Map<string, ProjectedSet>();
  const setEvents: { eventId: string; setId: string }[] = [];
  const timers = new Map<string, Timer>();
  let workout: Projection['workout'] | undefined;
  let routineSnapshot: RoutineSnapshot | undefined;
  let routineBlockIds = new Set<string>();
  let archived = false;
  let activeBlockId: string | undefined;
  let lastCommandId: string | undefined;
  let nextOrder = 0;
  for (const event of ordered) {
    if (event.event_type !== 'command' || enabled.get(event.id) === false) continue;
    const operations = event.payload.operations;
    const startingFromRoutine = operations.some(op => op.op === 'workout.create' && op.routine_snapshot);
    const [first] = operations;
    const isSetUndo = operations.length === 1 && first.op === 'entity.remove' &&
      first.entity_type === 'set' && setupSets.has(first.entity_id);
    for (const operation of operations) {
      const order = nextOrder++;
      if (operation.op === 'workout.create') {
        workout = { ...operation, status: 'active', ended_at: null };
        routineSnapshot = operation.routine_snapshot ?? undefined;
        const sessionBlocks = operations.flatMap(op => op.op === 'block.put' ? [op.block] : []);
        if (!sessionBlocks.length) {
          for (const group of routineSnapshot?.groups ?? []) groups.set(group.id, group);
          for (const block of routineSnapshot?.blocks ?? []) blocks.set(block.id, block);
          for (const record of routineSnapshot?.sets ?? []) {
            const projected = { record, eventId: event.id, deviceId: event.device_id };
            sets.set(record.id, projected);
            if (record.status === 'planned') plannedAtStart.set(record.id, projected);
          }
        }
        const routineBlocks = routineSnapshot ? (sessionBlocks.length ? sessionBlocks : [...routineSnapshot.blocks]) : [];
        routineBlockIds = new Set(routineBlocks.map(block => block.id));
        activeBlockId = routineBlocks.sort(positionOrder)[0]?.id;
      }
      if (!workout) continue;
      if (!isSetUndo) lastCommandId = event.id;
      switch (operation.op) {
        case 'workout.update': workout = operation; break;
        case 'group.put': groups.set(operation.group.id, operation.group); break;
        case 'block.put': {
          const prior = blocks.get(operation.block.id);
          if (!prior || prior.restSeconds !== operation.block.restSeconds) restOrder.set(operation.block.id, order);
          blocks.set(operation.block.id, operation.block);
          if (!startingFromRoutine) {
            activeBlockId = operation.block.id;
          }
          break;
        }
        case 'set.put': {
          const prior = sets.get(operation.set.id);
          const conflict = prior && prior.record.status !== 'planned' && prior.deviceId !== event.device_id &&
            operation.corrects_event_id !== prior.eventId;
          const record = conflict ? { ...operation.set, review_state: 'check_me' as const } : operation.set;
          const projected = { record, eventId: event.id, deviceId: event.device_id };
          sets.set(record.id, projected);
          if (record.status !== 'completed') logOrder.delete(record.id);
          else if (operation.corrects_event_id === null) logOrder.set(record.id, order);
          if (startingFromRoutine && record.status === 'planned') plannedAtStart.set(record.id, projected);
          setEvents.push({ eventId: event.id, setId: record.id });
          break;
        }
        case 'timer.put': timers.set(operation.timer.id, operation.timer); break;
        case 'entity.remove': {
          if (operation.entity_type === 'block') restOrder.delete(operation.entity_id);
          if (operation.entity_type === 'set') logOrder.delete(operation.entity_id);
          const planned = isSetUndo ? plannedAtStart.get(operation.entity_id) : undefined;
          if (planned) sets.set(operation.entity_id, planned);
          else ({ group: groups, block: blocks, set: sets, timer: timers })[operation.entity_type].delete(operation.entity_id);
          break;
        }
        case 'stream.archive': archived = true; break;
        case 'stream.restore': archived = false; break;
      }
    }
  }
  if (!workout) return null;
  const visibleBlocks = [...blocks.values()].sort(positionOrder)
    .map(block => block.group_id && !groups.has(block.group_id) ? { ...block, group_id: null } : block);
  const visibleSets = [...sets.values()].filter(set => blocks.has(set.record.block_id));
  for (const { record } of visibleSets) {
    const order = logOrder.get(record.id);
    if (order !== undefined && order > (restOrder.get(record.block_id) ?? -1)) restOrder.set(record.block_id, order);
  }
  const latestRestBlockByExercise = new Map<string, Block>();
  for (const block of visibleBlocks) {
    const prior = latestRestBlockByExercise.get(block.exercise_id);
    if (!prior || (restOrder.get(block.id) ?? -1) > (restOrder.get(prior.id) ?? -1)) {
      latestRestBlockByExercise.set(block.exercise_id, block);
    }
  }
  const completedSetEvents = new Map(visibleSets.filter(set => set.record.status === 'completed')
    .map(set => [set.record.id, set.eventId]));
  const latestSet = setEvents.reverse().find(set => completedSetEvents.get(set.setId) === set.eventId);
  const activeBlock = visibleBlocks.find(block => block.id === activeBlockId) ?? visibleBlocks.at(-1);
  const setsByBlock = new Map<string, ProjectedSet[]>();
  for (const set of visibleSets) {
    const prior = setsByBlock.get(set.record.block_id);
    if (prior) prior.push(set);
    else setsByBlock.set(set.record.block_id, [set]);
  }
  const activeSets = activeBlock && setsByBlock.get(activeBlock.id);
  const nextExercise = !archived && workout.status === 'active' && activeBlock && activeSets &&
    activeSets.some(({ record }) => record.status === 'completed' && plannedAtStart.has(record.id)) &&
    !activeSets.some(({ record }) => record.status === 'planned')
    ? visibleBlocks.slice(visibleBlocks.indexOf(activeBlock) + 1).find(block => {
      if (!routineBlockIds.has(block.id)) return false;
      const sets = setsByBlock.get(block.id);
      return !sets || sets.some(({ record }) => record.status === 'planned');
    })
    : undefined;
  return {
    streamId, workout, archived, lastCommandId, ...(routineSnapshot && { routineId: routineSnapshot.routine_id, routineSnapshot }),
    routineBlockIds, latestRestBlockByExercise,
    groups: [...groups.values()].sort(positionOrder),
    blocks: visibleBlocks,
    sets: visibleSets.sort((a, b) => positionOrder(a.record, b.record)),
    lastSetEventId: latestSet?.eventId,
    ...(latestSet && setupSets.get(latestSet.setId)?.has(latestSet.eventId) && { lastSetRemovalId: latestSet.setId }),
    timers: [...timers.values()].filter(timer => (!timer.block_id || blocks.has(timer.block_id)) &&
      (!timer.set_id || (sets.has(timer.set_id) && blocks.has(sets.get(timer.set_id)!.record.block_id)))),
    activeBlock, nextExercise,
  };
}

export function currentWorkout(events: readonly WorkoutEvent[]) {
  const streams = new Set([...events].sort(eventOrder).reverse().map(event => event.stream_id));
  for (const stream of streams) {
    const state = replay(events, stream);
    if (state && !state.archived && state.workout.status === 'active') return state;
  }
  return null;
}

export function metricsFor(set: SetRecord): Metrics {
  const weight = set.actual.find(item => item.code === 'weight');
  return {
    reps: set.actual.find(item => item.code === 'reps')?.value ?? 0,
    ...(weight && (weight.unit === 'kg' || weight.unit === 'lb') && { weight: { value: weight.value, unit: weight.unit } }),
  };
}

export function lastSet(state: Projection | null) {
  return state?.sets.filter(set => set.record.block_id === state.activeBlock?.id && set.record.status === 'completed').at(-1);
}

export function measurements(metrics: Metrics) {
  const out: Measurement[] = [{
    measurement_id: '00000000-0000-4000-8000-000000000001', code: 'reps',
    label: 'Repetitions', dimension: 'count', value: metrics.reps, unit: 'rep',
  }];
  if (metrics.weight) out.push({
    measurement_id: '00000000-0000-4000-8000-000000000002', code: 'weight',
    label: 'Combined external weight', dimension: 'mass', value: metrics.weight.value, unit: metrics.weight.unit,
  });
  return out;
}

export function compile(
  intent: Intent, state: Projection | null,
  env: { uuid: () => string; now: string; timezone: string; source: Source; review: SetRecord['review_state'] },
): { streamId: string; body: EventBody } {
  const operations: Operation[] = [];
  const streamId = state?.streamId ?? env.uuid();
  const exercise = intent.kind === 'start' || intent.kind === 'log' ? intent.exercise : undefined;
  let activeBlock = state?.activeBlock;
  if (!state && (intent.kind === 'start' || exercise)) {
    operations.push({ op: 'workout.create', name: 'Workout', notes: '', started_at: env.now, timezone: env.timezone, routine_snapshot: null });
  }
  if (exercise && (intent.kind === 'start' || exercise.id !== activeBlock?.exercise_id)) {
    const planned = state?.blocks.find(block => {
      if (block.exercise_id !== exercise.id) return false;
      const sets = state.sets.filter(({ record }) => record.block_id === block.id);
      return (sets.length === 0 && state.routineBlockIds.has(block.id)) || sets.some(({ record }) => record.status === 'planned');
    });
    if (planned) {
      activeBlock = planned;
    } else {
      const previous = state?.latestRestBlockByExercise.get(exercise.id) ??
        state?.routineSnapshot?.blocks.find(block => block.exercise_id === exercise.id);
      activeBlock = {
        id: env.uuid(), exercise_id: exercise.id, exercise_name: exercise.name,
        category: exercise.category, position: (state?.blocks.at(-1)?.position ?? -1) + 1, group_id: null, notes: '',
        ...(previous?.restSeconds !== undefined && { restSeconds: previous.restSeconds }),
      };
    }
    operations.push({ op: 'block.put', block: activeBlock });
  }
  if (intent.kind === 'start') {
    if (!operations.length) throw new Error('A workout is already active. Say “start” and an exercise name.');
  } else if (intent.kind === 'undo') {
    if (intent.target === 'set' && state?.lastSetRemovalId) {
      operations.push({ op: 'entity.remove', entity_type: 'set', entity_id: state.lastSetRemovalId });
      return { streamId, body: { event_type: 'command', target_event_id: null, payload: { source: env.source, operations } } };
    }
    const target = intent.target === 'set' ? state?.lastSetEventId : state?.lastCommandId;
    if (!target) throw new Error(intent.target === 'set' ? 'There is no set to undo.' : 'There is nothing to undo.');
    return { streamId, body: { event_type: 'undo', target_event_id: target, payload: {} } };
  } else {
    if (!activeBlock) throw new Error('Start an exercise first.');
    if (intent.kind === 'log') {
      const planned = state?.sets.find(({ record }) => record.block_id === activeBlock?.id && record.status === 'planned')?.record;
      operations.push({ op: 'set.put', corrects_event_id: null, set: {
        id: planned?.id ?? env.uuid(), block_id: activeBlock.id,
        position: planned?.position ?? (state?.sets.at(-1)?.record.position ?? -1) + 1,
        set_type: planned?.set_type ?? 'working', status: 'completed', targets: planned?.targets ?? [], actual: measurements(intent.metrics),
        review_state: env.review, performed_at: env.now, notes: '',
      } });
    } else {
      const previous = lastSet(state);
      if (!previous) throw new Error('There is no set for this exercise yet.');
      if (intent.kind === 'correct') {
        const changed = measurements({ ...metricsFor(previous.record), ...intent.metrics });
        operations.push({ op: 'set.put', corrects_event_id: previous.eventId, set: {
          ...previous.record, actual: [...changed, ...previous.record.actual.filter(item => !['weight', 'reps'].includes(item.code))],
          review_state: env.review,
        } });
      } else {
        const planned = state?.sets.find(({ record }) => record.block_id === activeBlock?.id && record.status === 'planned')?.record;
        operations.push({ op: 'set.put', corrects_event_id: null, set: {
          ...previous.record, id: planned?.id ?? env.uuid(),
          position: planned?.position ?? (state?.sets.at(-1)?.record.position ?? -1) + 1,
          targets: planned?.targets ?? [],
          set_type: planned?.set_type ?? previous.record.set_type,
          performed_at: env.now, review_state: env.review,
        } });
      }
    }
  }
  return { streamId, body: { event_type: 'command', target_event_id: null, payload: { source: env.source, operations } } };
}

export function makeWorkoutCommands(
  store: WorkoutStore, clock: { uuid: () => string; now: () => string; timezone: () => string },
): WorkoutCommands {
  return {
    project: currentWorkout,
    async execute(intent, state, source, review) {
      let expectedEventCount: number | undefined;
      // Completion removes a workout from the active projection, but its final
      // command must remain undoable until another workout takes its place.
      if (!state && intent.kind === 'undo' && intent.target !== 'set') {
        const events = await store.listEvents();
        expectedEventCount = events.length;
        if (currentWorkout(events)) throw new Error('The active workout changed. Try undo again.');
        const streams = new Set([...events].sort(eventOrder).reverse().map(event => event.stream_id));
        for (const stream of streams) {
          const completed = replay(events, stream);
          if (!completed) continue;
          const last = events.find(event => event.id === completed.lastCommandId);
          if (!completed.archived && completed.workout.status === 'completed' && last?.event_type === 'command' &&
              last.payload.operations.length === 1 && last.payload.operations[0].op === 'workout.update' &&
              last.payload.operations[0].status === 'completed') state = completed;
          break;
        }
      }
      const candidate = compile(intent, state, { uuid: clock.uuid, now: clock.now(), timezone: clock.timezone(), source, review });
      return store.append(candidate.streamId, candidate.body, expectedEventCount);
    },
  };
}
