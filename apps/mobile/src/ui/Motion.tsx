import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';

const MotionContext = createContext<{ reducedMotion: boolean; tabPosition: Animated.Value } | null>(null);

/** Lives above the stack so the tab indicator keeps its position between screens. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const [reducedMotion, setReducedMotion] = useState(true);
  const [tabPosition] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReducedMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  return <MotionContext.Provider value={{ reducedMotion, tabPosition }}>{children}</MotionContext.Provider>;
}

export function useMotion() {
  const motion = useContext(MotionContext);
  if (!motion) throw new Error('Motion controls must be inside MotionProvider.');
  return motion;
}
