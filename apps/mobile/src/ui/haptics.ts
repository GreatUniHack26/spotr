import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export type Haptic = 'selection' | 'success' | 'warning' | 'start';
let enabled = true;
export function setHapticsEnabled(value: boolean) { enabled = value; }
export function feedback(kind: Haptic = 'selection') {
  if (!enabled) return;
  try {
    const effect = Platform.OS === 'android'
      ? Haptics.performAndroidHapticsAsync(kind === 'success' ? Haptics.AndroidHaptics.Confirm : kind === 'warning' ? Haptics.AndroidHaptics.Reject : Haptics.AndroidHaptics.Segment_Tick)
      : kind === 'selection' ? Haptics.selectionAsync()
        : kind === 'start' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)
          : Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    void effect.catch(() => {});
  } catch { /* Unsupported engines must never prevent logging. */ }
}
