import { forwardRef, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { feedback, type Haptic } from './haptics';

let reduced = true;
const listeners = new Set<() => void>();
let subscription: ReturnType<typeof AccessibilityInfo.addEventListener> | undefined;
function publish(value: boolean) { reduced = value; listeners.forEach(listener => listener()); }
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void AccessibilityInfo.isReduceMotionEnabled().then(publish).catch(() => {});
    subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', publish);
  }
  return () => { listeners.delete(listener); if (!listeners.size) { subscription?.remove(); subscription = undefined; } };
}
export function useReducedMotion() { return useSyncExternalStore(subscribe, () => reduced, () => true); }
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const MotionPressable = forwardRef<ComponentRef<typeof Pressable>, PressableProps & { haptic?: Haptic | false }>(function MotionPressable({ style, onPress, onPressIn, onPressOut, haptic = 'selection', ...props }, ref) {
  const reduce = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [pressed, setPressed] = useState(false);
  useEffect(() => () => scale.stopAnimation(), [scale]);
  const animate = (toValue: number) => {
    if (reduce) { scale.setValue(1); return; }
    Animated.spring(scale, { toValue, speed: 38, bounciness: 3, useNativeDriver: true }).start();
  };
  return <AnimatedPressable {...props} ref={ref}
    style={[typeof style === 'function' ? style({ pressed }) : style, { transform: [{ scale: reduce ? 1 : scale }] }]}
    onPressIn={event => { setPressed(true); animate(0.975); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); animate(1); onPressOut?.(event); }}
    onPress={event => { if (haptic) feedback(haptic); onPress?.(event); }} />;
});

export type SlideDirection = 'forward' | 'back';
export function MotionEntry({ children, style, trigger, direction }: { children: ReactNode; style?: StyleProp<ViewStyle>; trigger?: string | number; direction?: SlideDirection }) {
  const reduce = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useLayoutEffect(() => {
    if (reduce) { progress.setValue(1); return; }
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: direction ? 360 : 260, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [direction, progress, reduce, trigger]);
  const offset = progress.interpolate({ inputRange: [0, 1], outputRange: [direction === 'back' ? -32 : direction ? 32 : 8, 0] });
  return <Animated.View style={[style, { opacity: progress, transform: [direction ? { translateX: offset } : { translateY: offset }] }]}>{children}</Animated.View>;
}
