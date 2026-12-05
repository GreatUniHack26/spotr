import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { VoiceWave } from './VoiceWave';
import { useVoiceMeter } from './useVoiceMeter';

export function VoiceOrb({ active = false, busy = false, readLevel = () => 0, compact = false }: {
  active?: boolean; busy?: boolean; readLevel?: () => number; compact?: boolean;
}) {
  const level = useVoiceMeter(active, readLevel);
  return <View style={[styles.stage, compact && { height: 200 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={[styles.halo, active && styles.activeHalo]} />
    <LinearGradient colors={['#FFFFFF', '#E4E5E7', '#F9F9FA']} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={styles.disc}>
      <View style={styles.inner}><VoiceWave size={66} active={active} busy={busy} level={level} /></View>
    </LinearGradient>
  </View>;
}

const styles = StyleSheet.create({
  stage: { height: 250, width: '100%', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 208, height: 208, borderRadius: 104, borderWidth: 1, borderColor: '#202022' },
  activeHalo: { borderColor: '#687F33' },
  disc: { width: 174, height: 174, borderRadius: 87, padding: 3, borderWidth: 1, borderColor: '#B6B8BC', boxShadow: '0 12px 40px rgba(0,0,0,0.35)' },
  inner: { flex: 1, borderRadius: 84, borderWidth: 1, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
});
