import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useMotion } from './MotionProvider';

/** Four rounded strokes echo the voice control asset without a font or image dependency. */
export function VoiceWave({ size = 36, active = false, busy = false, level }: {
  size?: number; active?: boolean; busy?: boolean; level?: { current: number };
}) {
  const { reducedMotion } = useMotion();
  const [pulse] = useState(() => new Animated.Value(0));
  const [amplitude] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reducedMotion || (!active && !busy)) { pulse.setValue(0); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: busy ? 500 : 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(pulse, { toValue: 0, duration: busy ? 500 : 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [active, busy, pulse, reducedMotion]);
  useEffect(() => {
    if (!active || reducedMotion || !level) { amplitude.setValue(0); return; }
    const timer = setInterval(() => {
      Animated.timing(amplitude, { toValue: Math.max(0, Math.min(1, level.current)), duration: 100, useNativeDriver: true, isInteraction: false }).start();
    }, 100);
    return () => { clearInterval(timer); amplitude.stopAnimation(); };
  }, [active, amplitude, level, reducedMotion]);
  return <View style={[styles.wave, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {[0.38, 1, 0.7, 0.32].map((height, index) => <Animated.View key={index} style={{
      width: size * 0.115, height: size * height, borderRadius: size,
      backgroundColor: '#141416', opacity: busy ? 0.55 : 1,
      transform: [{ scaleY: reducedMotion ? 1 : Animated.add(1, Animated.add(Animated.multiply(pulse, index % 2 ? -0.22 : 0.35), Animated.multiply(amplitude, index % 2 ? -0.25 : 0.9))) }],
    }} />)}
  </View>;
}

const styles = StyleSheet.create({ wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } });
