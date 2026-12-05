import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, type AccessibilityState } from 'react-native';
import { useMotion } from './MotionProvider';
import { feedback } from './haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Native layered surface, not a web button or a bitmap asset stretched around text. */
export function RaisedButton({ label, onPress, disabled = false, secondary = false, accessibilityState }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
  accessibilityState?: Pick<AccessibilityState, 'busy' | 'expanded' | 'selected'>;
}) {
  const { reducedMotion } = useMotion();
  const [travel] = useState(() => new Animated.Value(0));
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const shadow = pressed ? styles.down.boxShadow : secondary ? styles.secondary.boxShadow : styles.base.boxShadow;
  useEffect(() => () => travel.stopAnimation(), [travel]);
  function animate(toValue: number) {
    if (reducedMotion) { travel.setValue(0); return; }
    Animated.spring(travel, { toValue, stiffness: 520, damping: 30, mass: 0.6, useNativeDriver: true }).start();
  }
  return <AnimatedPressable accessibilityRole="button" accessibilityState={{ disabled, ...accessibilityState }}
    aria-busy={accessibilityState?.busy} aria-pressed={Platform.OS === 'web' ? accessibilityState?.selected : undefined}
    disabled={disabled} onPress={() => { feedback('selection'); onPress(); }}
    onPressIn={() => { setPressed(true); animate(1); }} onPressOut={() => { setPressed(false); animate(0); }}
    onHoverIn={() => { if (!disabled) setHovered(true); }} onHoverOut={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={[styles.base, secondary && styles.secondary, pressed && styles.down,
      focused && { boxShadow: `${shadow}, 0 0 0 3px #FFFFFF` }, disabled && styles.disabled,
      { transform: [{ translateY: reducedMotion ? 0 : travel.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) },
        { scale: reducedMotion ? 1 : travel.interpolate({ inputRange: [0, 1], outputRange: [1, 0.985] }) }] }]}>
    <LinearGradient pointerEvents="none" colors={secondary ? ['#3C4049', '#282B32', '#1F2127'] : [hovered ? '#E2FFA5' : '#D3FF79', '#B4F22E', '#A5DF24']}
      locations={[0, 0.48, 1]} style={[styles.face, secondary && styles.secondaryFace]}>
      <Text style={[styles.label, secondary && styles.secondaryLabel]}>{label}</Text>
    </LinearGradient>
  </AnimatedPressable>;
}

const styles = StyleSheet.create({
  base: { borderRadius: 28, marginBottom: 4, backgroundColor: '#668A13',
    boxShadow: '0 4px 0 #5C7D11, 0 10px 20px rgba(147,194,31,0.13), 0 3px 8px rgba(0,0,0,0.6)' },
  secondary: { backgroundColor: '#101216', boxShadow: '0 4px 0 #090A0D, 0 10px 20px rgba(0,0,0,0.45)' },
  face: { minHeight: 56, borderRadius: 28, borderWidth: 1, borderColor: '#B6E94F', borderTopColor: '#EAFFC0',
    borderBottomColor: '#789F22', paddingHorizontal: 22, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  secondaryFace: { borderColor: '#3D424D', borderTopColor: '#626A78', borderBottomColor: '#16191F' },
  label: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: '#111803', textAlign: 'center' },
  secondaryLabel: { color: '#F5F5F7' },
  down: { boxShadow: '0 1px 0 #405411, 0 3px 8px rgba(0,0,0,0.45)' },
  disabled: { opacity: 0.4, boxShadow: 'none' },
});
