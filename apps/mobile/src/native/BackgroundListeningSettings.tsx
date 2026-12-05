import { Text } from 'react-native';
import { s } from '../ui/components';

export function BackgroundListeningSettings() {
  return <>
    <Text style={s.muted}>Hands-free listening can continue while your iPhone is locked during an active workout. The orange microphone indicator shows when iOS is using your mic. Stop listening or force-quit Spotr to stop capture.</Text>
    <Text style={s.muted}>On builds with Live Activities, the Lock Screen and Dynamic Island can show the current exercise, your latest set and the timer.</Text>
    <Text style={s.muted}>To start with Siri, say “Start a workout with Spotr.” To use the Action Button on a supported iPhone, add Spotr’s Start workout action in Shortcuts, then select it in Settings → Action Button → Shortcut.</Text>
  </>;
}
