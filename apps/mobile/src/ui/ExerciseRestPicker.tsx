import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, s } from './components';
import { routineRestLabel, routineRestOptions } from './routineRest';

export function ExerciseRestPicker({ exerciseName, restSeconds, disabled, onChange }: {
  exerciseName: string; restSeconds?: number; disabled: boolean; onChange: (seconds?: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = restSeconds || undefined;
  const close = () => setOpen(false);
  return <>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, expanded: open }}
      aria-expanded={Platform.OS === 'web' ? open : undefined}
      accessibilityLabel={`Rest for ${exerciseName}: ${current === undefined ? 'off' : `${current} seconds`}`}
      disabled={disabled} onPress={() => setOpen(true)} style={[styles.pill, disabled && s.disabled]}>
      <View style={styles.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.crown} /><View style={styles.hand} />
      </View>
      <Text style={[s.body, s.numbers]}>Rest: {routineRestLabel(current)}</Text>
    </Pressable>
    <Modal visible={open} transparent onRequestClose={close}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={s.spread}>
            <View style={{ flex: 1 }}>
              <Text style={s.heading} accessibilityRole="header">Rest timer</Text>
              <Text style={s.muted}>{exerciseName}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close rest timer picker" onPress={close} style={styles.close}>
              <Text style={s.body}>✕</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.options} contentContainerStyle={styles.grid}>
            {routineRestOptions.map(seconds => {
              const selected = current === seconds;
              return <Pressable key={seconds ?? 'off'} accessibilityRole="button"
                accessibilityLabel={seconds === undefined ? 'Off' : `${seconds} seconds`}
                accessibilityState={{ disabled, selected }} aria-pressed={Platform.OS === 'web' ? selected : undefined}
                disabled={disabled} onPress={() => { close(); onChange(seconds); }}
                style={[styles.option, selected && styles.selected, disabled && s.disabled]}>
                <Text style={[s.body, s.numbers, selected && s.accent]}>{routineRestLabel(seconds)}</Text>
              </Pressable>;
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  pill: { ...s.secondaryButton, borderRadius: 999, minWidth: 48, minHeight: 48, paddingHorizontal: 14,
    paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%' },
  icon: { width: 16, height: 16, borderWidth: 1.5, borderColor: colors.lime, borderRadius: 8, marginTop: 3 },
  crown: { width: 6, height: 2, borderRadius: 1, backgroundColor: colors.lime, position: 'absolute', top: -5, left: 3.5 },
  hand: { width: 5, height: 1.5, borderRadius: 1, backgroundColor: colors.lime, position: 'absolute', top: 5, left: 5.5,
    transform: [{ rotate: '-45deg' }] },
  backdrop: { flex: 1, justifyContent: 'flex-end', padding: 16, backgroundColor: 'rgba(0,0,0,0.8)' },
  sheet: { ...s.card, width: '100%', maxWidth: 480, maxHeight: '90%', alignSelf: 'center', gap: 12 },
  close: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  options: { flexGrow: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { ...s.secondaryButton, minWidth: 48, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: colors.lime },
});
