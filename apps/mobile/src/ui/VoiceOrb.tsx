import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { Glass } from './Glass';
import { useReducedMotion } from './motion';
import { useVoiceMeter } from './useVoiceMeter';

export function VoiceOrb({ active = false, busy = false, readLevel = () => 0, compact = false }: { active?: boolean; busy?: boolean; readLevel?: () => number; compact?: boolean }) {
  const level = useVoiceMeter(active, readLevel);
  const reduce = useReducedMotion();
  const [opaque, setOpaque] = useState(false);
  const [wave] = useState(() => new Animated.Value(0));
  const [amplitude] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceTransparencyEnabled?.().then(value => { if (mounted) setOpaque(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOpaque);
    return () => { mounted = false; listener.remove(); };
  }, []);
  useEffect(() => {
    if (reduce || (!active && !busy)) { wave.setValue(0); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: 1, duration: busy ? 1200 : 2700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(wave, { toValue: 0, duration: busy ? 1200 : 2700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start(); return () => animation.stop();
  }, [active, busy, reduce, wave]);
  useEffect(() => {
    if (!active || reduce) { amplitude.setValue(0); return; }
    const timer = setInterval(() => { Animated.timing(amplitude, { toValue: Math.max(0, Math.min(1, level.current)), duration: 150, useNativeDriver: true, isInteraction: false }).start(); }, 80);
    return () => { clearInterval(timer); amplitude.stopAnimation(); };
  }, [active, amplitude, level, reduce]);
  const shape = useMemo(() => ({
    scale: Animated.add(1, Animated.add(Animated.multiply(wave, 0.018), Animated.multiply(amplitude, 0.09))),
    rotation: wave.interpolate({ inputRange: [0, 1], outputRange: ['-18deg', '18deg'] }),
    counterRotation: wave.interpolate({ inputRange: [0, 1], outputRange: ['15deg', '-20deg'] }),
    rise: Animated.multiply(amplitude, -20),
  }), [amplitude, wave]);
  const reflection = <><LinearGradient colors={['#FFFFFF30', '#FFFFFF00', '#FFFFFF0A']} locations={[0, 0.48, 1]} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={styles.fill} /><View style={styles.innerRim} /><LinearGradient colors={['#FFFFFF66', '#FFFFFF00']} style={styles.glint} start={{ x: 0.25, y: 0 }} end={{ x: 0.75, y: 1 }} /></>;
  return <View style={[styles.stage, compact && styles.compact]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={[styles.halo, { opacity: active ? 0.9 : 0.35, transform: [{ scale: shape.scale }] }]}><LinearGradient colors={['#B4F22E00', '#B4F22E14', '#B4F22E00']} style={styles.fill} /></Animated.View>
    <Animated.View style={[styles.orb, { transform: [{ scale: shape.scale }] }]}>
      <LinearGradient colors={opaque ? ['#13200C', '#172710'] : ['#4B604633', '#0A110CF0', '#293C2655']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fill} />
      <Animated.View style={[styles.wave, { opacity: busy ? 0.55 : 0.85, transform: [{ rotate: shape.rotation }, { translateY: shape.rise }] }]}><LinearGradient colors={['#D1FF82', '#77A943', '#233C1C00']} locations={[0, 0.25, 1]} start={{ x: 0.2, y: 0 }} end={{ x: 0.85, y: 1 }} style={styles.fill} /></Animated.View>
      <Animated.View style={[styles.wave, styles.secondWave, { transform: [{ rotate: shape.counterRotation }, { translateY: shape.rise }] }]}><LinearGradient colors={['#E8FFD280', '#A4DF5266', '#0D2E0A00']} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={styles.fill} /></Animated.View>
      {opaque ? <View style={styles.surface}>{reflection}</View> : <Glass radius={114} style={styles.surface}>{reflection}</Glass>}
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  stage: { height: 300, width: '100%', alignItems: 'center', justifyContent: 'center' }, compact: { height: 228, transform: [{ scale: 0.82 }] },
  halo: { position: 'absolute', width: 280, height: 280, borderRadius: 140, overflow: 'hidden' },
  orb: { width: 228, height: 228, borderRadius: 114, overflow: 'hidden', backgroundColor: '#091009', borderWidth: 1, borderColor: '#D8EFD166' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  wave: { position: 'absolute', width: 320, height: 224, borderRadius: 120, left: -48, top: 92, overflow: 'hidden' },
  secondWave: { left: -62, top: 104, opacity: 0.8 },
  surface: { position: 'absolute', top: 0, bottom: 0, right: 0, left: 0, borderRadius: 114 },
  innerRim: { position: 'absolute', top: 7, bottom: 7, left: 7, right: 7, borderRadius: 106, borderWidth: 1, borderColor: '#FFFFFF12' },
  glint: { position: 'absolute', width: 164, height: 92, borderRadius: 90, left: 10, top: 6, opacity: 0.45, transform: [{ rotate: '-28deg' }] },
});
