import type { Projection, WorkoutEvent } from '@spotr/domain';

export const restAdjustmentSeconds = 15;
export const maxRestSeconds = 10 * 60;
export const restCompletionMs = 3000;

export type RestTimer = { setId: string; endsAt: number; complete: boolean };

export function restTimerAfterCommit(
  timer: RestTimer | null, event: WorkoutEvent, workout: Projection | null, now: number,
): RestTimer | null {
  const operation = event.event_type === 'command' && event.payload.operations.find(op =>
    op.op === 'set.put' && op.set.status === 'completed' && op.corrects_event_id === null);
  if (operation && operation.op === 'set.put' && event.stream_id === workout?.streamId) {
    const duration = restForBlock(workout, operation.set.block_id);
    return duration === null ? null : { setId: operation.set.id, endsAt: now + duration * 1000, complete: false };
  }
  return timer && hasRestSet(workout, timer.setId) ? timer : null;
}

function restForBlock(workout: Projection, blockId: string) {
  const seconds = workout.blocks.find(block => block.id === blockId)?.restSeconds;
  return seconds !== undefined && seconds > 0 ? Math.min(seconds, maxRestSeconds) : null;
}

function hasRestSet(workout: Projection | null, setId: string) {
  if (!workout) return false;
  const set = workout.sets.find(({ record }) => record.id === setId && record.status === 'completed');
  return !!set && restForBlock(workout, set.record.block_id) !== null;
}

export function restoreRestTimer(value: string | null, workout: Projection | null, now: number): RestTimer | null {
  if (!value) return null;
  try {
    const saved: unknown = JSON.parse(value);
    if (saved && typeof saved === 'object' &&
      'setId' in saved && typeof saved.setId === 'string' && hasRestSet(workout, saved.setId) &&
      'endsAt' in saved && typeof saved.endsAt === 'number' && Number.isFinite(saved.endsAt) && saved.endsAt > now) {
      return { setId: saved.setId, endsAt: saved.endsAt, complete: false };
    }
  } catch {
    return null;
  }
  return null;
}

export function remainingRestSeconds(endsAt: number, now: number) {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function adjustRestTimer(timer: RestTimer, direction: -1 | 1, now: number): RestTimer {
  if (timer.complete || timer.endsAt <= now) return timer;
  const delta = restAdjustmentSeconds * 1000;
  const endsAt = direction === 1
    ? Math.max(timer.endsAt, Math.min(timer.endsAt + delta, now + maxRestSeconds * 1000))
    : Math.max(timer.endsAt - delta, Math.min(timer.endsAt, now + 1000));
  return endsAt === timer.endsAt ? timer : { ...timer, endsAt };
}
