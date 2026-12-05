import type { useWorkoutController } from '../workoutController';

type Controller = ReturnType<typeof useWorkoutController>;

let snapshot: Controller | null = null;
const listeners = new Set<() => void>();

export function getBackgroundWorkoutSnapshot() { return snapshot; }

export function subscribeBackgroundWorkout(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publishBackgroundWorkout(controller: Controller) {
  snapshot = controller;
  listeners.forEach(listener => listener());
}
