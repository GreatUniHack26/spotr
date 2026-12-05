import { Link, router } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type AccessibilityState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glass } from './Glass';
import { MotionPressable as Pressable } from './motion';

export const colors = { ink: '#000000', text: '#F5F5F7', muted: '#A0A0A4', quiet: '#858589', lime: '#B4F22E', line: '#232325' };

export function Wordmark() {
  return <Image source={require('../../assets/brand-wordmark.png')} style={{ width: 102, height: 32 }} resizeMode="contain" accessibilityLabel="spotr" />;
}

export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return <SafeAreaView style={s.page}>
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function Button({ label, onPress, disabled = false, secondary = false, accessibilityState }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
  accessibilityState?: Pick<AccessibilityState, 'busy' | 'expanded' | 'selected'>;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, ...accessibilityState }}
    aria-busy={accessibilityState?.busy} aria-pressed={Platform.OS === 'web' ? accessibilityState?.selected : undefined}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, secondary && s.secondaryButton, pressed && s.pressed, disabled && s.disabled]}>
    <Text style={[s.buttonText, secondary && s.secondaryButtonText]}>{label}</Text>
  </Pressable>;
}

export function Back({ href = '/', label = 'Back' }: { href?: '/' | '/settings' | '/onboarding' | '/profile'; label?: string }) {
  return <Pressable accessibilityRole="button" style={s.back} onPress={() => router.dismissTo(href)}>
    <Text style={s.body}>‹  {label}</Text>
  </Pressable>;
}

export function Tabs({ active }: { active: 'workout' | 'activity' | 'profile' | 'settings' }) {
  return <Glass radius={999} style={s.tabBar}>
    {([{ key: 'workout', href: '/', label: 'Workout' }, { key: 'profile', href: '/profile', label: 'Profile' },
      { key: 'settings', href: '/settings', label: 'Settings' }] as const).map(tab =>
      <Link key={tab.key} href={tab.href} replace asChild>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: active === tab.key }} style={StyleSheet.flatten([s.tab, active === tab.key && s.activeTab])}>
          <Text style={[s.tabText, active === tab.key && s.activeTabText]}>{tab.label}</Text>
        </Pressable>
      </Link>)}
  </Glass>;
}

export function Waveform({ active = false }: { active?: boolean }) {
  return <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {[8, 14, 24, 12, 32, 42, 22, 34, 16, 26, 12, 7].map((height, i) =>
      <View key={i} style={{ width: 3, height, borderRadius: 3, backgroundColor: active ? colors.lime : '#555558' }} />)}
  </View>;
}

export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.ink },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 28, gap: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  display: { color: colors.text, fontSize: 46, lineHeight: 48, letterSpacing: -2.1, fontWeight: '600' },
  title: { color: colors.text, fontSize: 34, lineHeight: 38, letterSpacing: -1.3, fontWeight: '600' },
  heading: { color: colors.text, fontSize: 21, lineHeight: 26, fontWeight: '600', letterSpacing: -0.4 },
  body: { color: colors.text, fontSize: 16, lineHeight: 24 },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 23 },
  caption: { color: colors.quiet, fontSize: 13, lineHeight: 19 },
  accent: { color: colors.lime },
  gap: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  card: { padding: 24, gap: 20, borderRadius: 28, borderWidth: 1, borderColor: '#303033', backgroundColor: '#0D0D0F' },
  divider: { height: 1, backgroundColor: colors.line },
  button: { minHeight: 56, paddingHorizontal: 22, paddingVertical: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  buttonText: { fontSize: 16, fontWeight: '600', color: '#000000', textAlign: 'center' },
  secondaryButton: { backgroundColor: '#19191B', borderWidth: 1, borderColor: '#37373A' },
  secondaryButtonText: { color: colors.text },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.4 },
  back: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: 16 },
  input: { color: colors.text, fontSize: 16, lineHeight: 22, minHeight: 54, padding: 16, borderWidth: 1, borderColor: '#454549', borderRadius: 24, backgroundColor: '#101012' },
  numbers: { fontVariant: ['tabular-nums'] },
  badge: { color: colors.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#353538', borderRadius: 999, overflow: 'hidden' },
  tabBar: { alignSelf: 'center', width: '94%', maxWidth: 512, flexDirection: 'row', flexWrap: 'wrap', padding: 6, marginBottom: Platform.OS === 'web' ? 16 : 8 },
  tab: { flexGrow: 1, flexBasis: 'auto', minWidth: 80, maxWidth: '100%', minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 12 },
  activeTab: { backgroundColor: '#F5F5F7' },
  tabText: { fontSize: 14, fontWeight: '500', color: colors.muted, textAlign: 'center', flexShrink: 1, maxWidth: '100%' },
  activeTabText: { color: '#000000' },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 44, gap: 4 },
});
