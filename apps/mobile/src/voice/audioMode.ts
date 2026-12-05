import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { AppState, Platform, TurboModuleRegistry } from 'react-native';
import { loadNative } from './local';

export function mixAudio(allowsRecording = false) {
  return setAudioModeAsync({ allowsRecording, playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
}

export async function duckAudio(kind: 'clip' | 'speech', isListening: () => boolean) {
  if (Platform.OS === 'ios') {
    const native = await loadNative();
    if (native) {
      const current = native.getAudioSessionCategoryAndOptionsIOS();
      const recordingCategory = current.category === 'playAndRecord';
      // Changing the session's options while recording interrupts the mic. In the foreground it
      // restarts at once; on a locked phone iOS won't let it restart, so listening would die.
      // Locked, Spotr speaks over the music without ducking it.
      if (recordingCategory && AppState.currentState !== 'active') return () => {};
      native.setCategoryIOS({
        category: recordingCategory ? current.category : 'playback',
        mode: recordingCategory ? current.mode : 'default',
        categoryOptions: recordingCategory
          ? [...current.categoryOptions.filter(option => option !== 'duckOthers'), 'duckOthers']
          : ['duckOthers'],
      });
      return () => {
        const latest = native.getAudioSessionCategoryAndOptionsIOS();
        if (latest.categoryOptions.includes('duckOthers')) {
          native.setCategoryIOS({
            ...latest, categoryOptions: [...latest.categoryOptions.filter(option => option !== 'duckOthers' && option !== 'mixWithOthers'), 'mixWithOthers'],
          });
        }
      };
    }
  }
  if (Platform.OS === 'android' && kind === 'speech' && TurboModuleRegistry.get('AudioAPIModule')) {
    const { AudioManager } = await import('react-native-audio-api');
    AudioManager.observeAudioInterruptions('gainTransientMayDuck');
    return () => AudioManager.observeAudioInterruptions(false);
  }
  await setAudioModeAsync({
    allowsRecording: isListening(), playsInSilentMode: true, interruptionMode: 'duckOthers',
  });
  const restore = () => mixAudio(isListening());
  if (Platform.OS !== 'android' || kind !== 'speech') return restore;

  // Expo Go lacks AudioAPIModule. Hold Expo Audio focus without playing a source while system TTS speaks.
  let focusPlayer: ReturnType<typeof createAudioPlayer> | undefined;
  const releaseFocus = async () => {
    try { focusPlayer?.remove(); } finally { await restore(); }
  };
  try {
    focusPlayer = createAudioPlayer(null, { keepAudioSessionActive: true });
    focusPlayer.play();
  } catch (error) {
    await releaseFocus();
    throw error;
  }
  return releaseFocus;
}
