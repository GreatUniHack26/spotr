import type { Projection } from '@spotr/domain';

type WorkoutState = Pick<Projection, 'streamId' | 'archived'> & { workout: Pick<Projection['workout'], 'status'> };

export function shouldAutoListen(handsFree: boolean, previous: WorkoutState | null, next: WorkoutState | null) {
  return Boolean(handsFree && next?.workout.status === 'active' && !next.archived &&
    (previous?.streamId !== next.streamId || previous.archived || previous.workout.status !== 'active'));
}

export function canFinishWhileListening(phase: 'idle' | 'starting' | 'recording' | 'busy', handsFreeListening: boolean) {
  return phase === 'idle' || (phase === 'recording' && handsFreeListening);
}

/**
 * What to do when on-device wake listening can't start. Hands-free never falls back to
 * cloud wake listening: that would stream every word to ElevenLabs before "Hey Spotr".
 * Cloud speech is only used after the user has asked for it (push-to-talk).
 */
export function voiceCaptureFallback(automatic: boolean) {
  return automatic ? 'manual-only' : 'push-to-talk';
}

/** Only explicit, whole-utterance answers can resolve a pending save. */
export function confirmationReply(text: string): 'confirm' | 'discard' | null {
  const reply = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().replace(/\s+/g, ' ');
  if (['yes', 'yes please', 'confirm', 'correct', 'save it', 'thats right'].includes(reply)) return 'confirm';
  if (['no', 'no thanks', 'cancel', 'discard', 'discard it', 'dont save', 'no discard it'].includes(reply)) return 'discard';
  return null;
}

export class RealtimeSessionExpiredError extends Error {}

/** Renew only the known server limit, not network/permission/auth failures. */
export function shouldRenewSession(error: Error | undefined, continuous: boolean, connectedAt: number, now = Date.now()) {
  return continuous && error instanceof RealtimeSessionExpiredError && now - connectedAt >= 240_000;
}

/**
 * After the last planned set of an exercise, Spotr says what's next, in place of the beep.
 * Only when a logged or repeated set newly makes it the next exercise, so it's said once.
 */
export function nextExerciseCue(intent: { kind: string }, before: Pick<Projection, 'nextExercise'> | null,
  after: Pick<Projection, 'nextExercise'> | null) {
  const next = after?.nextExercise;
  if ((intent.kind !== 'log' && intent.kind !== 'same') || !next || next.id === before?.nextExercise?.id) return null;
  return `Next, ${next.exercise_name}.`;
}

/** "Workout done", "I'm done", "that's it for today", "end workout"… */
export function workoutDone(text: string) {
  const said = text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return /^(?:(?:ok(?:ay)?|alright|right) )?(?:(?:the )?(?:workout|session|training) (?:is )?(?:done|finished|over|complete)|(?:im|were|i am|we are) (?:all )?(?:done|finished)(?: (?:for today|for the day|training|with the workout))?|(?:thats|that is) (?:it|all) for (?:today|the day)|(?:end|finish|stop|complete) (?:the |my )?(?:workout|session)|done for (?:today|the day))(?: (?:thanks|thank you|please))?$/.test(said);
}

/**
 * Drops set-count chatter that isn't part of the set ("I'm on number two now", "my second set
 * of"), which the parser otherwise reads as a count of several sets.
 */
export function withoutSetChatter(text: string) {
  return text
    .replace(/\b(?:i'?m|i am|we'?re|this is|that was)\s+(?:on\s+)?(?:set\s+)?(?:number\s+)?(?:one|two|three|four|five|six|\d+)(?:\s+now)?\b[,.]?/gi, ' ')
    .replace(/\bmy\s+(?:first|second|third|fourth|fifth|last|next|\d+(?:st|nd|rd|th))\s+set(?:\s+of)?\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}
