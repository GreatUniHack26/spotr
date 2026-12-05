import type { WorkoutEvent } from '@spotr/domain';

export function recentWorkoutActions(events: readonly WorkoutEvent[]) {
  const routineStreams = new Set(events.flatMap(event =>
    event.event_type === 'command' && event.payload.operations.some(op => op.op === 'routine.create') ? [event.stream_id] : [],
  ));
  return events.filter(event => !routineStreams.has(event.stream_id)).slice(-50).reverse();
}
