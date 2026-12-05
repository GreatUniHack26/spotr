import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { useWorkout } from '../App';
import { useReducedMotion } from './motion';

if (Platform.OS !== 'web') { void SplashScreen.preventAutoHideAsync().catch(() => {}); SplashScreen.setOptions({ fade: false }); }

/** Native launch artwork hands off to the same artwork; local readiness starts the exit. */
export function LaunchScreen({ children }: { children: ReactNode }) {
  const { preferences } = useWorkout();
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [progress] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible || reduce) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start(); return () => animation.stop();
  }, [pulse, reduce, visible]);
  useEffect(() => {
    if (!preferences || !visible) return;
    const animation = Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false });
    animation.start(({ finished }) => { if (finished) setVisible(false); });
    return () => animation.stop();
  }, [preferences, progress, reduce, visible]);
  return <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }} accessibilityElementsHidden={visible} importantForAccessibility={visible ? 'no-hide-descendants' : 'auto'}>{children}</View>
    {visible && <Animated.View accessibilityLabel="Starting spotr" style={[styles.cover, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
      onLayout={() => { if (Platform.OS !== 'web') void SplashScreen.hideAsync().catch(() => {}); }}>
      <Animated.View style={{ alignItems: 'center', width: 180, height: 57, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, reduce ? 1 : 1.06] }) }] }}>
        <Image source={require('../../assets/brand-wordmark.png')} style={{ width: 180, height: 57 }} resizeMode="contain" accessibilityLabel="spotr" />
        <View style={styles.bars}>{[0, 1, 2, 3, 4].map(index => <Animated.View key={index} style={[styles.bar, { height: index === 2 ? 18 : index % 2 ? 12 : 6, opacity: reduce ? 1 : pulse.interpolate({ inputRange: [0, 1], outputRange: index % 2 ? [0.35, 1] : [1, 0.35] }), transform: [{ scaleY: reduce ? 1 : pulse.interpolate({ inputRange: [0, 1], outputRange: index % 2 ? [0.65, 1] : [1, 0.65] }) }] }]} />)}</View>
      </Animated.View>
    </Animated.View>}
  </View>;
}
const styles = StyleSheet.create({ cover: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center', zIndex: 100 }, bars: { position: 'absolute', top: 85, height: 20, flexDirection: 'row', alignItems: 'center', gap: 4 }, bar: { width: 3, borderRadius: 2, backgroundColor: '#B4F22E' } });
