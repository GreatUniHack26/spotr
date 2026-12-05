import { setAudioModeAsync } from 'expo-audio';
import { Platform, TurboModuleRegistry } from 'react-native';
import { sampleRate, type PcmInput } from './pcm';

export const supportsPcm = () => Platform.OS === 'ios' && !!TurboModuleRegistry.get('AudioAPIModule');

export const microphone: PcmInput = {
  async start(push, fail) {
    const { AudioManager, AudioRecorder } = await import('react-native-audio-api');
    if (await AudioManager.requestRecordingPermissions() !== 'Granted') throw new Error('Microphone permission was denied.');
    AudioManager.setSystemOptions({ ios: { category: 'playAndRecord', mode: 'voiceChat',
      allowHaptics: true,
      options: ['defaultToSpeaker', 'allowBluetoothHFP', 'mixWithOthers'] } });
    AudioManager.observeAudioInterruptions(true);
    const recorder = new AudioRecorder();
    recorder.onError(error => fail(new Error(error.message)));
    const callback = recorder.onAudioReady({ sampleRate, bufferLength: 1600, channelCount: 1 },
      ({ buffer }) => push(buffer.getChannelData(0)));
    let stopped: Promise<void> | undefined;
    function stop() {
      if (stopped) return stopped;
      AudioManager.observeAudioInterruptions(false);
      recorder.clearOnAudioReady();
      recorder.clearOnError();
      stopped = recorder.stop().then(() => {}).finally(() => setAudioModeAsync({ allowsRecording: false }));
      return stopped;
    }
    if (callback.status === 'error') {
      await stop();
      throw new Error(callback.message);
    }
    const result = await recorder.start();
    if (result.status === 'error') {
      await stop();
      throw new Error(result.message);
    }
    return stop;
  },
};
