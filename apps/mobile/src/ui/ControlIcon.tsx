import { View } from 'react-native';

/** Native shapes keep the small controls consistent across system fonts. */
export function ControlIcon({ name, color = '#F5F5F7' }: { name: 'microphone' | 'pause' | 'close' | 'settings' | 'send'; color?: string }) {
  return <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
    {name === 'microphone' ? <>
      <View style={{ position: 'absolute', top: 2, width: 8, height: 13, borderRadius: 5, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 9, width: 16, height: 11, borderBottomLeftRadius: 9, borderBottomRightRadius: 9, borderColor: color, borderWidth: 1.8, borderTopWidth: 0 }} />
      <View style={{ position: 'absolute', top: 19, height: 4, width: 1.8, backgroundColor: color }} />
    </> : name === 'pause' ? <View style={{ flexDirection: 'row', gap: 5 }}><View style={{ width: 3, height: 16, borderRadius: 1, backgroundColor: color }} /><View style={{ width: 3, height: 16, borderRadius: 1, backgroundColor: color }} /></View>
      : name === 'close' ? <>{[-45, 45].map(angle => <View key={angle} style={{ position: 'absolute', width: 18, height: 1.8, borderRadius: 1, backgroundColor: color, transform: [{ rotate: `${angle}deg` }] }} />)}</>
        : name === 'send' ? <><View style={{ position: 'absolute', top: 4, left: 11.1, width: 1.8, height: 17, borderRadius: 1, backgroundColor: color }} />{[-45, 45].map((angle, index) => <View key={angle} style={{ position: 'absolute', top: 6.6, left: index === 0 ? 3.5 : 10.5, width: 10, height: 1.8, borderRadius: 1, backgroundColor: color, transform: [{ rotate: `${angle}deg` }] }} />)}</>
          : <>{[5, 12, 19].map((top, index) => <View key={top} style={{ position: 'absolute', top, left: 3, width: 18, height: 1.5, backgroundColor: color }}><View style={{ position: 'absolute', top: -2, left: index === 1 ? 3 : 11, width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: color }} /></View>)}</>}
  </View>;
}
