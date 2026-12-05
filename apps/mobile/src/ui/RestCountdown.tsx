import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { maxRestSeconds, remainingRestSeconds, restAdjustmentSeconds } from '../restTimer';
import { Glass } from './Glass';
import { s } from './components';

export function RestCountdown() {
  const { restTimer, adjustRest, skipRest } = useWorkout();
  const deadline = restTimer && !restTimer.complete ? restTimer.endsAt : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [deadline]);

  if (!restTimer) return null;
  const seconds = Math.min(maxRestSeconds, remainingRestSeconds(restTimer.endsAt, now));
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <Glass radius={20} style={styles.timer}>
    <View style={styles.readout}>
      {restTimer.complete
        ? <Text style={[s.body, s.accent]} accessibilityLiveRegion="polite">Rest complete</Text>
        : <><Text style={s.caption}>Rest timer</Text><Text style={[s.heading, s.accent, s.numbers]}>{time}</Text></>}
    </View>
    <View style={styles.controls}>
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
  readout: { flex: 1 },
  controls: { flexDirection: 'row', gap: 6 },
  control: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});
