import type { Projection } from '@spotr/domain';
import { weightText, type WeightUnit } from '../workoutPresentation.ts';
import { workoutActivity } from './workoutActivity.ts';

export type SiriCommand = { id: string } & (
  | { kind: 'start' }
  | { kind: 'log'; weight: number; reps: number }
  | { kind: 'same' }
  | { kind: 'undo' }
  | { kind: 'exercise'; name: string }
  | { kind: 'status' }
  | { kind: 'finish' }
  | { kind: 'coach'; question: string }
);

const kinds = new Set(['start', 'log', 'same', 'undo', 'exercise', 'status', 'finish', 'coach']);

export function parseSiriCommand(payload: string): SiriCommand | null {
  let value: unknown;
  try { value = JSON.parse(payload); } catch { return null; }
  if (!value || typeof value !== 'object') return null;
  const command = value as Record<string, unknown>;
  if (typeof command.id !== 'string' || typeof command.kind !== 'string' || !kinds.has(command.kind)) return null;
  if (command.kind === 'log' && (typeof command.weight !== 'number' || typeof command.reps !== 'number')) return null;
  if (command.kind === 'exercise' && typeof command.name !== 'string') return null;
  if (command.kind === 'coach' && typeof command.question !== 'string') return null;
  return command as SiriCommand;
}

export function siriSetText(weight: number, reps: number, unit: WeightUnit) {
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return null;
  if (!Number.isFinite(weight) || weight < 0 || weight > 1000) return null;
  return weight === 0 ? `${reps} reps` : `${weightText(weight)} ${unit} for ${reps}`;
}

export function siriSetReply(weight: number, reps: number, unit: WeightUnit, exercise: string | undefined, target: string) {
  const set = weight === 0 ? `${reps} reps` : `${weightText(weight)} ${unit} for ${reps}`;
  return [`Logged ${set}${exercise ? ` on ${exercise}` : ''}.`, target].filter(Boolean).join(' ');
}

export function siriStatusReply(state: Projection | null, unit: WeightUnit, target: string, now = Date.now()) {
  const activity = workoutActivity(state, '', unit);
  if (!activity) return 'No workout is running. Say “Begin my workout in Spotr” to start one.';
  if (activity.exercise === 'Workout' && !state?.activeBlock) {
    return 'Your workout is running. Say “Switch exercise in Spotr” to pick an exercise.';
  }
  const sets = `${activity.setCount} ${activity.setCount === 1 ? 'set' : 'sets'} done`;
  const parts = [`${activity.exercise}: ${sets}${activity.lastSet ? `, last ${activity.lastSet}` : ''}.`];
  if (activity.restEndsAt) {
    const seconds = Math.max(0, Math.round((activity.restEndsAt - now) / 1000));
    if (seconds > 0) parts.push(`Rest ${seconds} more ${seconds === 1 ? 'second' : 'seconds'}.`);
  }
  if (target) parts.push(target);
  if (activity.nextExercise) parts.push(`Next up: ${activity.nextExercise}.`);
  return parts.join(' ');
}

export function siriReply(status: string) {
  if (status.startsWith('Command not recognized')) return 'I couldn’t log that. Open Spotr to check it.';
  if (status === 'Check the command before it is saved.') return 'Open Spotr to confirm that set before it’s saved.';
  if (status === 'Saved on this device.') return 'Saved.';
  return status;
}
