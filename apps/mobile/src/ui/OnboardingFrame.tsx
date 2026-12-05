import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { colors, Screen, s, Wordmark } from './components';
import { MotionEntry, MotionPressable as Pressable, type SlideDirection } from './motion';

export function OnboardingFrame({ step, total = 8, children, footer, onBack, backDisabled = false, direction = 'forward' }: { step: number; total?: number; children: ReactNode; footer: ReactNode; onBack?: () => void; backDisabled?: boolean; direction?: SlideDirection }) {
  return <Screen footer={<MotionEntry trigger={step}>{footer}</MotionEntry>}>
    <View style={s.header}><Wordmark />{onBack && <Pressable accessibilityRole="button" accessibilityLabel="Back" disabled={backDisabled} style={s.back} onPress={onBack}><Text style={s.body}>‹ Back</Text></Pressable>}</View>
    <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: step }} {...(Platform.OS === 'web' ? { 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': step } : {})} style={styles.progress} accessibilityLabel={`Onboarding step ${step} of ${total}`}>{Array.from({ length: total }, (_, i) => <View key={i} style={[styles.segment, i < step && { backgroundColor: colors.lime }]} />)}</View>
    <MotionEntry trigger={step} direction={direction} style={{ gap: 24 }}>{children}</MotionEntry>
  </Screen>;
}
export const onboardingStyles = StyleSheet.create({
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 24, paddingTop: 12, gap: 10 },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
const styles = StyleSheet.create({ progress: { flexDirection: 'row', gap: 5 }, segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#29292C' } });
