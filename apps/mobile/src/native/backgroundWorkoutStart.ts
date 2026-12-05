import type { Projection } from '@spotr/domain';
import { workoutActivity } from './workoutActivity.ts';

type ActivityData = NonNullable<ReturnType<typeof workoutActivity>>;

export async function startBackgroundWorkout({
  startWorkout, prepare, complete, isRecording, startRecording, stopRecording,
}: {
  startWorkout(): Promise<Projection | null>;
  prepare(activity: ActivityData): Promise<boolean>;
  complete(recording: boolean): Promise<boolean>;
  isRecording(): boolean;
  startRecording(): Promise<void>;
  stopRecording(): Promise<void>;
}) {
  const workout = await startWorkout();
  const activity = workoutActivity(workout, isRecording() ? 'Listening' : 'Connecting');
  if (!activity || !await prepare(activity)) { await complete(false); return; }
  const wasRecording = isRecording();
  if (!wasRecording) await startRecording();
  const recording = isRecording();
  if (!await complete(recording) && recording && !wasRecording) await stopRecording();
}
