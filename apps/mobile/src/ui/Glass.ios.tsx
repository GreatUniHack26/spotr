import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Glass as FallbackGlass } from './Glass.tsx';

export function Glass({ children, style, radius = 28 }: Parameters<typeof FallbackGlass>[0]) {
  if (!isGlassEffectAPIAvailable() || !isLiquidGlassAvailable()) {
    return <FallbackGlass style={style} radius={radius}>{children}</FallbackGlass>;
  }
  return <GlassView glassEffectStyle="regular" colorScheme="dark" style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
    {children}
  </GlassView>;
}
