import { setAudioModeAsync } from 'expo-audio';
import { Platform, TurboModuleRegistry } from 'react-native';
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
  return () => mixAudio(isListening());
}
