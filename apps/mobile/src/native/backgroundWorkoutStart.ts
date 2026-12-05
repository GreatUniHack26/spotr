import type { Projection } from '@spotr/domain';
import { workoutActivity } from './workoutActivity.ts';
import type { WeightUnit } from '../workoutPresentation';

type ActivityData = NonNullable<ReturnType<typeof workoutActivity>>;

export async function startBackgroundWorkout({
  startWorkout, prepare, complete, isRecording, startRecording, stopRecording, weightUnit,
}: {
  weightUnit?: WeightUnit;
  startWorkout(): Promise<Projection | null>;
  prepare(activity: ActivityData): Promise<boolean>;
  complete(recording: boolean): Promise<boolean>;
  isRecording(): boolean;
  startRecording(): Promise<void>;
  stopRecording(): Promise<void>;
}) {
  const workout = await startWorkout();
  const activity = workoutActivity(workout, isRecording() ? 'Listening' : 'Connecting', weightUnit);
  if (!activity || !await prepare(activity)) { await complete(false); return; }
  const wasRecording = isRecording();
  let authorized = false;
  try {
    if (!wasRecording) await startRecording();
    const recording = isRecording();
    const accepted = await complete(recording);
    authorized = recording && accepted;
  } finally {
    if (!wasRecording && !authorized) await stopRecording();
  }
}
