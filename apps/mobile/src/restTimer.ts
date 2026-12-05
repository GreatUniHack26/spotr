import type { Projection, WorkoutEvent } from '@spotr/domain';

export const restDurations = [60, 90, 120] as const;
export type RestDuration = typeof restDurations[number];
export const restAdjustmentSeconds = 15;

export type RestTimer = { setId: string; endsAt: number; complete: boolean };

export function restTimerAfterCommit(
  timer: RestTimer | null, event: WorkoutEvent, workout: Projection | null, duration: RestDuration, now: number,
): RestTimer | null {
  const operation = event.event_type === 'command' && event.payload.operations.find(op =>
    op.op === 'set.put' && op.set.status === 'completed' && op.corrects_event_id === null);
  if (operation && operation.op === 'set.put' && event.stream_id === workout?.streamId) {
    const block = workout.blocks.find(block => block.id === operation.set.block_id);
    if (block) return { setId: operation.set.id, endsAt: now + (block.restSeconds ?? duration) * 1000, complete: false };
  }
  return timer && workout?.sets.some(set => set.record.id === timer.setId && set.record.status === 'completed')
    ? timer : null;
}

export function remainingRestSeconds(endsAt: number, now: number) {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function adjustRestTimer(timer: RestTimer, direction: -1 | 1, now: number): RestTimer {
  if (timer.complete || timer.endsAt <= now) return timer;
  const endsAt = timer.endsAt + direction * restAdjustmentSeconds * 1000;
  return { ...timer, endsAt: Math.max(endsAt, Math.min(timer.endsAt, now + 1000)) };
}
