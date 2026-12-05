import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/** Restrained material fallback for platforms without native liquid glass. */
export function Glass({ children, style, radius = 28 }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  return <View style={[styles.surface, { borderRadius: radius }, style]}>
    <View pointerEvents="none" style={[styles.sheen, { borderTopLeftRadius: radius, borderTopRightRadius: radius }]} />
    {children}
  </View>;
}
const styles = StyleSheet.create({
  surface: { backgroundColor: 'rgba(255,255,255,0.035)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderTopColor: 'rgba(255,255,255,0.45)', overflow: 'hidden' },
  sheen: { position: 'absolute', left: 0, right: 0, top: 0, height: 24, backgroundColor: 'rgba(255,255,255,0.035)' },
});
