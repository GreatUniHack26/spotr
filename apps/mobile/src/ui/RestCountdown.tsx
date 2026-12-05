import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useWorkout } from '../App';
import { maxRestSeconds, remainingRestSeconds, restAdjustmentSeconds } from '../restTimer';
import { Glass } from './Glass';
import { s } from './components';

export function RestCountdown() {
  const { restTimer, adjustRest, skipRest } = useWorkout();
  const focused = useIsFocused();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.2;
  const deadline = focused && restTimer && !restTimer.complete ? restTimer.endsAt : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [deadline]);

  if (!focused || !restTimer) return null;
  const seconds = Math.min(maxRestSeconds, remainingRestSeconds(restTimer.endsAt, now));
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <Glass radius={20} style={[styles.timer, stacked && styles.stacked]}>
    <View style={[styles.readout, stacked && styles.stackedReadout]}>
      {!restTimer.complete && <>
        <Text style={s.caption}>Rest timer</Text>
        <Text role="timer" style={[s.heading, s.accent, s.numbers]}>{time}</Text>
      </>}
      <Text role={Platform.OS === 'web' ? 'status' : undefined} accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
        style={[s.body, s.accent, !restTimer.complete && styles.emptyStatus]}>
        {restTimer.complete ? 'Rest complete' : ''}
      </Text>
    </View>
    <View style={[styles.controls, stacked && styles.stackedControls]}>
      {!restTimer.complete && <>
        <TimerButton label={`−${restAdjustmentSeconds}s`} accessibilityLabel={`Subtract ${restAdjustmentSeconds} seconds`} onPress={() => adjustRest(-1)} />
        <TimerButton label={`+${restAdjustmentSeconds}s`} accessibilityLabel={`Add ${restAdjustmentSeconds} seconds`} disabled={seconds >= maxRestSeconds} onPress={() => adjustRest(1)} />
      </>}
      <TimerButton label={restTimer.complete ? 'Dismiss' : 'Skip'} accessibilityLabel={restTimer.complete ? 'Dismiss rest timer' : 'Skip rest'} onPress={skipRest} />
    </View>
  </Glass>;
}

function TimerButton({ label, accessibilityLabel, onPress, disabled = false }: {
  label: string; accessibilityLabel: string; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} accessibilityState={{ disabled }} onPress={onPress}
    style={({ pressed }) => [s.secondaryButton, styles.control, pressed && s.pressed, disabled && s.disabled]}>
    <Text style={[s.caption, s.secondaryButtonText]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  timer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: 12 },
  readout: { flex: 1, minWidth: 0 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  stackedReadout: { flex: 0 },
  stackedControls: { flexDirection: 'column', alignSelf: 'stretch' },
  emptyStatus: { position: 'absolute' },
  controls: { flexDirection: 'row', gap: 6 },
  control: { minWidth: Platform.OS === 'android' ? 48 : 44, minHeight: Platform.OS === 'android' ? 48 : 44,
    paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});
