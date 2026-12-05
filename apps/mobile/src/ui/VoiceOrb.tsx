import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from './components';
import { useVoiceMeter } from './useVoiceMeter';

export function VoiceOrb({ active = false, busy = false, readLevel = () => 0, compact = false }: {
  active?: boolean; busy?: boolean; readLevel?: () => number; compact?: boolean;
}) {
  const level = useVoiceMeter(active, readLevel);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [breath] = useState(() => new Animated.Value(0));
  const [amplitude] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReducedMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (reducedMotion || (!active && !busy)) { breath.setValue(0); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: busy ? 800 : 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(breath, { toValue: 0, duration: busy ? 800 : 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => { animation.stop(); };
  }, [active, breath, busy, reducedMotion]);
  useEffect(() => {
    if (!active || reducedMotion) { amplitude.setValue(0); return; }
    const timer = setInterval(() => {
      Animated.timing(amplitude, { toValue: level.current, duration: 100, useNativeDriver: true, isInteraction: false }).start();
    }, 80);
    return () => { clearInterval(timer); amplitude.stopAnimation(); };
  }, [active, amplitude, level, reducedMotion]);
  const scale = Animated.add(1, Animated.add(Animated.multiply(breath, 0.025), Animated.multiply(amplitude, 0.22)));
  return <View style={[styles.stage, compact && { height: 228, transform: [{ scale: 0.82 }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={[styles.halo, { opacity: active ? 0.7 : 0.25, transform: [{ scale }] }]} />
    <Animated.View style={[styles.outerRing, { transform: [{ scale }] }]} />
    <Animated.View style={[styles.orb, { opacity: busy ? 0.7 : 1, transform: [{ scale }] }]}>
      <View style={styles.shade} /><View style={styles.light} /><View style={styles.glint} />
      <View style={styles.mark}>{[18, 33, 44, 27, 14].map((height, i) =>
        <Animated.View key={i} style={{ height, width: 5, borderRadius: 8, backgroundColor: '#152500', transform: [{ scaleY: Animated.add(1, Animated.multiply(amplitude, i % 2 ? 0.5 : -0.35)) }] }} />)}</View>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  stage: { height: 284, width: '100%', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 256, height: 256, borderRadius: 128, backgroundColor: '#152200' },
  outerRing: { position: 'absolute', width: 230, height: 230, borderRadius: 115, borderWidth: 1, borderColor: '#3B4D1B' },
  orb: { width: 192, height: 192, borderRadius: 96, overflow: 'hidden', backgroundColor: colors.lime, borderWidth: 1, borderColor: '#D7FF8A' },
  shade: { position: 'absolute', width: 260, height: 190, borderRadius: 130, backgroundColor: '#70A51B', left: 34, top: 75, transform: [{ rotate: '-30deg' }] },
  light: { position: 'absolute', width: 250, height: 170, borderRadius: 125, backgroundColor: '#CAFF68', left: -73, top: -30, transform: [{ rotate: '-30deg' }] },
  glint: { position: 'absolute', width: 110, height: 50, borderRadius: 55, backgroundColor: '#E2FFAA', left: 13, top: 14, opacity: 0.5, transform: [{ rotate: '-30deg' }] },
  mark: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
});
