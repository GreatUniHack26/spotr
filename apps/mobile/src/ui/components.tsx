import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glass } from './Glass';
import { colors } from './colors';
import { useMotion } from './MotionProvider';
import { VoiceButton } from './VoiceButton';
import { NativeTabScene } from './NativeTabScene';
import { TabSceneInset } from './TabSceneInset';

export { colors } from './colors';

export function Wordmark() {
  return <Image source={require('../../assets/brand-wordmark.png')} style={{ width: 102, height: 32 }} resizeMode="contain" accessibilityLabel="spotr" />;
}

export function Screen({ children, footer, voiceOverlay = false }: { children: ReactNode; footer?: ReactNode; voiceOverlay?: boolean }) {
  const nativeTabScene = useContext(NativeTabScene);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const hasFooter = !!footer;
  useEffect(() => {
    if (!hasFooter) return;
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, [hasFooter]);
  return <SafeAreaView style={s.page} edges={nativeTabScene ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}><TabSceneInset>
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {children}
        </ScrollView>
      {voiceOverlay && !keyboardVisible && <View pointerEvents="box-none" style={s.voiceDock}><VoiceButton /></View>}
      {(!voiceOverlay || !keyboardVisible) && footer}
    </KeyboardAvoidingView>
  </TabSceneInset></SafeAreaView>;
}

export function Button({ label, onPress, disabled = false, secondary = false }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, secondary && s.secondaryButton, pressed && s.pressed, disabled && s.disabled]}>
    <Text style={[s.buttonText, secondary && s.secondaryButtonText]}>{label}</Text>
  </Pressable>;
}

export function Back({ href = '/', label = 'Back' }: { href?: '/' | '/settings' | '/onboarding' | '/profile'; label?: string }) {
  return <Pressable accessibilityRole="button" style={s.back} onPress={() => router.dismissTo(href)}>
    <Text style={s.body}>‹  {label}</Text>
  </Pressable>;
}

export function Tabs({ active }: { active: 'workout' | 'profile' | 'settings' }) {
  const nativeTabScene = useContext(NativeTabScene);
  return nativeTabScene ? null : <PreviewTabs active={active} />;
}

function PreviewTabs({ active }: { active: 'workout' | 'profile' | 'settings' }) {
  const { reducedMotion, tabPosition } = useMotion();
  const [width, setWidth] = useState(0);
  const track = useRef<ComponentRef<typeof View>>(null);
  const left = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const suppressClickUntil = useRef(0);
  const [dragging, setDragging] = useState(false);
  const tabs = [{ key: 'workout', href: '/', label: 'Workout' }, { key: 'profile', href: '/profile', label: 'Profile' },
    { key: 'settings', href: '/settings', label: 'Settings' }] as const;
  const index = tabs.findIndex(tab => tab.key === active);
  function position(pageX: number) { return Math.max(0, Math.min(2, (pageX - left.current) / (width / 3) - 0.5)); }
  function reset() {
    setDragging(false);
    if (reducedMotion) tabPosition.setValue(index);
    else Animated.spring(tabPosition, { toValue: index, speed: 24, bounciness: 3, useNativeDriver: true }).start();
  }
  useFocusEffect(useCallback(() => {
    if (reducedMotion) { tabPosition.stopAnimation(); tabPosition.setValue(index); return; }
    const animation = Animated.spring(tabPosition, { toValue: index, speed: 20, bounciness: 3, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [index, reducedMotion, tabPosition]));
  return <Glass radius={32} style={s.tabBar}>
    <View ref={track} role="tablist" accessibilityLabel="Main navigation" style={s.tabTrack}
      onStartShouldSetResponderCapture={event => { start.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }; return false; }}
      onMoveShouldSetResponderCapture={event => width > 0 && Math.abs(event.nativeEvent.pageX - start.current.x) > 7
        && Math.abs(event.nativeEvent.pageX - start.current.x) > Math.abs(event.nativeEvent.pageY - start.current.y)}
      onResponderGrant={event => { tabPosition.stopAnimation(); setDragging(true); tabPosition.setValue(position(event.nativeEvent.pageX)); }}
      onResponderMove={event => tabPosition.setValue(position(event.nativeEvent.pageX))}
      onResponderRelease={event => {
        suppressClickUntil.current = Date.now() + 150;
        if (Math.abs(event.nativeEvent.pageY - start.current.y) > 80) { reset(); return; }
        const destination = Math.round(position(event.nativeEvent.pageX));
        setDragging(false);
        if (destination === index) reset();
        else router.replace(tabs[destination].href);
      }}
      onResponderTerminate={reset} onResponderTerminationRequest={() => false}
      onLayout={event => { setWidth(event.nativeEvent.layout.width); track.current?.measureInWindow(x => { left.current = x; }); }}>
      <Animated.View pointerEvents="none" style={[s.tabIndicator, { width: width / 3, opacity: width ? 1 : 0,
        transform: [{ translateX: Animated.multiply(tabPosition, width / 3) }, { scale: dragging && !reducedMotion ? 1.035 : 1 }] }]} />
      {tabs.map((tab, i) => <Link key={tab.key} href={tab.href} replace asChild role="tab" aria-selected={active === tab.key}
        onPress={event => { if (Date.now() < suppressClickUntil.current) event.preventDefault(); }}>
        <Pressable accessibilityLabel={tab.label}
          style={StyleSheet.flatten(s.tab)}>
          <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ transform: [
            { translateY: reducedMotion ? 0 : tabPosition.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, -2, 0], extrapolate: 'clamp' }) },
            { scale: reducedMotion ? 1 : tabPosition.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [1, 1.08, 1], extrapolate: 'clamp' }) },
          ] }}><TabIcon name={tab.key} selected={active === tab.key} /></Animated.View>
          <Text style={[s.tabText, active === tab.key && s.activeTabText]}>{tab.label}</Text>
        </Pressable>
      </Link>)}
    </View>
  </Glass>;
}

function TabIcon({ name, selected }: { name: 'workout' | 'profile' | 'settings'; selected: boolean }) {
  const color = selected ? colors.ink : colors.muted;
  if (name === 'profile') return <View style={s.tabIcon}>
    <View style={{ position: 'absolute', top: 0, width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: color }} />
    <View style={{ position: 'absolute', bottom: 0, width: 21, height: 10, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderWidth: 2, borderBottomWidth: 0, borderColor: color }} />
  </View>;
  if (name === 'settings') return <View style={[s.tabIcon, { flexDirection: 'column', gap: 5 }]}>{[6, 13, 5].map((left, i) =>
    <View key={i} style={{ width: 22, height: 2, backgroundColor: color, borderRadius: 1 }}>
      <View style={{ position: 'absolute', left, top: -2, width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
    </View>)}</View>;
  return <View style={s.tabIcon}><View style={{ position: 'absolute', width: 24, height: 3, backgroundColor: color }} />
    {[10, 19, 19, 10].map((height, i) => <View key={i} style={{ width: 4, height, borderRadius: 1.5, backgroundColor: color }} />)}
  </View>;
}

export function Waveform({ active = false }: { active?: boolean }) {
  return <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {[8, 14, 24, 12, 32, 42, 22, 34, 16, 26, 12, 7].map((height, i) =>
      <View key={i} style={{ width: 3, height, borderRadius: 3, backgroundColor: active ? colors.lime : '#555558' }} />)}
  </View>;
}

export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.ink },
  voiceDock: { width: '100%', maxWidth: 560, alignSelf: 'center' },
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
  card: { padding: 24, gap: 20, borderRadius: 28, borderWidth: 1, borderColor: '#252528', backgroundColor: '#101012' },
  divider: { height: 1, backgroundColor: colors.line },
  button: { minHeight: 56, paddingHorizontal: 22, paddingVertical: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  buttonText: { fontSize: 16, fontWeight: '600', color: '#000000', textAlign: 'center' },
  secondaryButton: { backgroundColor: '#19191B', borderWidth: 1, borderColor: '#37373A' },
  secondaryButtonText: { color: colors.text },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.4 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: 16 },
  input: { color: colors.text, fontSize: 16, lineHeight: 22, minHeight: 54, padding: 16, borderWidth: 1, borderColor: '#454549', borderRadius: 24, backgroundColor: '#101012' },
  numbers: { fontVariant: ['tabular-nums'] },
  badge: { color: colors.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#353538', borderRadius: 999, overflow: 'hidden' },
  tabBar: { alignSelf: 'center', width: '90%', maxWidth: 480, padding: 5, marginBottom: Platform.OS === 'web' ? 16 : 8, backgroundColor: 'rgba(30,31,34,0.72)' },
  tabTrack: { flexDirection: 'row' },
  tabIndicator: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 27, backgroundColor: 'rgba(240,242,246,0.92)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)' },
  tab: { flex: 1, minHeight: 60, borderRadius: 27, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4, paddingVertical: 9 },
  tabIcon: { width: 24, height: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabText: { fontSize: 11, lineHeight: 15, fontWeight: '600', color: colors.muted, textAlign: 'center', flexShrink: 1, maxWidth: '100%' },
  activeTabText: { color: '#000000' },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 44, gap: 4 },
});
