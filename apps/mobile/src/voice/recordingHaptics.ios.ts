import { requireOptionalNativeModule } from 'expo';

export function allowRecordingHaptics() {
  const native = requireOptionalNativeModule<{ allowRecordingHaptics?(): Promise<void> }>('SpotrWorkout');
  void native?.allowRecordingHaptics?.()?.catch(() => {});
}
