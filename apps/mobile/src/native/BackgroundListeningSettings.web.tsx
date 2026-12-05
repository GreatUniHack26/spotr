import { Text } from 'react-native';
import { s } from '../ui/components';

export function BackgroundListeningSettings() {
  return <Text style={s.muted}>Keep Spotr open while listening in the browser. Locked-screen listening and Live Activities require the native iPhone app.</Text>;
}
