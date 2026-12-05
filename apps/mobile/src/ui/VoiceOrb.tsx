import { useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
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
      <LinearGradient colors={['#F0FFD2', '#BCFA45', '#78AB22', '#213700']} locations={[0, 0.35, 0.72, 1]} start={{ x: 0.15, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.fill} />
      <Animated.View style={[styles.fluid, { transform: [{ rotate: breath.interpolate({ inputRange: [0, 1], outputRange: ['-25deg', '25deg'] }) }, { translateX: Animated.multiply(amplitude, 22) }] }]}>
        <LinearGradient colors={['#C6FF69', '#90CB2C', '#C5FF6A00']} start={{ x: 0, y: 0.7 }} end={{ x: 0.8, y: 0.2 }} style={styles.fill} />
      </Animated.View>
      <LinearGradient colors={['#FFFFFFA0', '#FFFFFF00']} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={styles.glint} />
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  stage: { height: 284, width: '100%', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 256, height: 256, borderRadius: 128, backgroundColor: '#152200' },
  outerRing: { position: 'absolute', width: 230, height: 230, borderRadius: 115, borderWidth: 1, borderColor: '#3B4D1B' },
  orb: { width: 204, height: 204, borderRadius: 102, overflow: 'hidden', backgroundColor: colors.lime, borderWidth: 1, borderColor: '#D7FF8A80' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  fluid: { position: 'absolute', width: 290, height: 200, borderRadius: 140, left: -50, top: 54, overflow: 'hidden' },
  glint: { position: 'absolute', width: 160, height: 80, borderRadius: 90, left: 8, top: 8, opacity: 0.65, transform: [{ rotate: '-30deg' }] },
});
