import { eventOrder, replay, type WorkoutEvent } from '@spotr/domain';

export const activityLimit = 50;

function planProgress(events: readonly WorkoutEvent[], streamId: string) {
  const start = events.find(event => event.event_type === 'command' &&
    event.payload.operations.some(op => op.op === 'workout.create' && op.routine_snapshot));
  if (!start) return null;
  const initial = replay([start], streamId);
  const current = replay(events, streamId);
  if (!initial || !current) return null;
  const completed = new Set(current.sets.flatMap(({ record }) => record.status === 'completed' ? [record.id] : []));
  const totals = new Map<string, { planned: number; completed: number }>();
  for (const { record } of initial.sets) {
    if (record.status !== 'planned') continue;
    const total = totals.get(record.block_id) ?? { planned: 0, completed: 0 };
    total.planned++;
    if (completed.has(record.id)) total.completed++;
    totals.set(record.block_id, total);
  }
  const exercises = initial.blocks.flatMap(block => {
    const total = totals.get(block.id);
    return total ? [{ id: block.id, name: block.exercise_name, ...total }] : [];
  });
  return exercises.length ? { name: current.workout.name, exercises } : null;
}

export function activityRows(events: readonly WorkoutEvent[]) {
  const importedRoutineStreams = new Set(events.flatMap(event =>
    event.event_type === 'command' && event.payload.source === 'import' &&
      event.payload.operations.some(op => op.op === 'routine.create') ? [event.stream_id] : [],
  ));
  const recent = events.filter(event => !importedRoutineStreams.has(event.stream_id))
    .sort(eventOrder).reverse().slice(0, activityLimit);
  const recentIds = new Set(recent.map(event => event.id));
  const byStream = new Map<string, WorkoutEvent[]>(recent.map(event => [event.stream_id, []]));
  for (const event of events) byStream.get(event.stream_id)?.push(event);
  const restUpdates = new Set<string>();
  for (const stream of byStream.values()) {
    const ordered = [...stream].sort(eventOrder);
    for (const [index, event] of ordered.entries()) {
      if (!recentIds.has(event.id) || event.event_type !== 'command' || event.payload.operations.length !== 1) continue;
      const [op] = event.payload.operations;
      if (op.op !== 'block.put') continue;
      const prior = replay(ordered.slice(0, index), event.stream_id)?.activeBlock;
      if (prior?.id === op.block.id && prior.restSeconds !== op.block.restSeconds) restUpdates.add(event.id);
    }
  }
  return recent.map(event => {
    const stream = byStream.get(event.stream_id);
    byStream.delete(event.stream_id);
    return { event, restUpdated: restUpdates.has(event.id), progress: stream ? planProgress(stream, event.stream_id) : null };
  });
}
