import { LinearGradient } from 'expo-linear-gradient';
import { router, useRootNavigationState } from 'expo-router';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { colors } from './colors';
import { useMotion } from './MotionProvider';
import { VoiceWave } from './VoiceWave';
import { canReturnToVoice } from './voiceNavigation';

/** A navigation control, not an implicit request for microphone access. */
export function VoiceButton() {
  const app = useWorkout();
  const navigationState = useRootNavigationState();
  const { reducedMotion } = useMotion();
  const [press] = useState(() => new Animated.Value(1));
  const active = app.phase === 'recording';
  const busy = app.phase === 'starting' || app.phase === 'busy';
  const label = active ? 'Listening' : busy ? 'Working' : 'Voice';
  function animate(toValue: number) {
    if (reducedMotion) return;
    Animated.spring(press, { toValue, speed: 30, bounciness: 4, useNativeDriver: true }).start();
  }
  return <View style={styles.position} pointerEvents="box-none">
    <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Voice active. Open voice controls' : 'Open voice'}
      accessibilityHint="Opens voice and text chat controls" onPress={() => {
        if (canReturnToVoice(navigationState)) router.dismissTo('/voice');
        else router.push('/voice');
      }}
      onPressIn={() => animate(0.94)} onPressOut={() => animate(1)} style={styles.target}>
      <Animated.View style={[styles.shadow, { transform: [{ scale: reducedMotion ? 1 : press }] }]}>
        <LinearGradient colors={['#FFFFFF', '#E4E5E7', '#F9F9FA']} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={styles.disc}>
          <View style={styles.inner}><VoiceWave size={30} active={active} busy={busy} /></View>
        </LinearGradient>
        {(active || busy) && <View style={[styles.dot, busy && { backgroundColor: '#A0A0A4' }]} />}
      </Animated.View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  position: { alignSelf: 'flex-end', marginRight: 20, paddingVertical: 12 },
  target: { minWidth: 80, minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 24 },
  shadow: { borderRadius: 36, boxShadow: '0 8px 28px rgba(0,0,0,0.45)' },
  disc: { width: 68, height: 68, borderRadius: 34, borderWidth: 1, borderColor: '#B6B8BC', padding: 2 },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 32, borderWidth: 1, borderColor: '#FFFFFF' },
  dot: { position: 'absolute', top: 1, right: 1, width: 13, height: 13, borderRadius: 7, borderWidth: 3, borderColor: colors.ink, backgroundColor: colors.lime },
  label: { color: colors.text, fontSize: 12, fontWeight: '500', lineHeight: 16, textShadowColor: '#000000', textShadowRadius: 4 },
});
