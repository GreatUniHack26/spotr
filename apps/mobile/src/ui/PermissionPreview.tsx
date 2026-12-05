import { StyleSheet, Text, View } from 'react-native';
import { colors, s } from './components';

export function PermissionPreview({ speech = false }: { speech?: boolean }) {
  return <View style={styles.stage} accessibilityLabel="Voice logging preview">
    <Text style={[s.caption, styles.caption]}>PREVIEW</Text>
    <View style={[styles.bubble, styles.top]}><Text style={s.muted}>{speech ? '“60 kilos for 8.”' : 'Bench press'}</Text></View>
    <View style={styles.circle} accessible={false}>
      <View style={styles.capsule} /><View style={styles.cradle} /><View style={styles.stem} /><View style={styles.foot} />
    </View>
    <View style={[styles.bubble, styles.bottom]}><Text style={s.body}>60 <Text style={s.caption}>kg</Text></Text><View style={styles.separator} /><Text style={s.body}>8 <Text style={s.caption}>reps</Text></Text><Text style={s.accent}>✓</Text></View>
    <View style={styles.faintLine} />
  </View>;
}
const styles = StyleSheet.create({
  stage: { height: 240, width: '100%', alignItems: 'center', justifyContent: 'center' }, caption: { position: 'absolute', top: 4 },
  bubble: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, borderWidth: 1, borderColor: '#FFFFFF14', borderRadius: 18, backgroundColor: '#141715', paddingHorizontal: 20, minHeight: 48 },
  top: { position: 'absolute', top: 38, transform: [{ rotate: '-4deg' }, { translateX: -28 }], opacity: 0.65 },
  bottom: { position: 'absolute', bottom: 20, transform: [{ rotate: '3deg' }, { translateX: 20 }], borderColor: '#B4F22E38' },
  circle: { width: 86, height: 86, borderRadius: 43, backgroundColor: '#B4F22E', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#DBFF92' },
  capsule: { position: 'absolute', top: 20, width: 14, height: 26, borderRadius: 8, backgroundColor: '#17200D' },
  cradle: { position: 'absolute', top: 35, width: 27, height: 20, borderBottomLeftRadius: 15, borderBottomRightRadius: 15, borderWidth: 2, borderTopWidth: 0, borderColor: '#17200D' },
  stem: { position: 'absolute', top: 54, height: 9, width: 2, backgroundColor: '#17200D' }, foot: { position: 'absolute', top: 62, width: 15, height: 2, borderRadius: 1, backgroundColor: '#17200D' },
  separator: { width: 1, height: 20, backgroundColor: '#FFFFFF18' }, faintLine: { position: 'absolute', bottom: 0, width: 80, height: 1, backgroundColor: colors.line },
});
