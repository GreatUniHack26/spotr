import type { Transcript } from '@spotr/domain';
import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { allowRecordingHaptics } from './recordingHaptics';
import { normalizeLocalConfidence, type Capture, type SpeechRecognizer } from './recognizer';

export async function loadNative(): Promise<typeof ExpoSpeechRecognitionModule | null> {
  if (!requireOptionalNativeModule('ExpoSpeechRecognition')) return null;
  return (await import('expo-speech-recognition')).ExpoSpeechRecognitionModule;
}

export async function hasLocalRecognition() {
  const native = await loadNative();
  return !!(native?.supportsOnDeviceRecognition() && native.isRecognitionAvailable());
}

export const localRecognizer: SpeechRecognizer = {
  async start({ saveAudio, keyterms, onTranscript, onEnd }): Promise<Capture | null> {
    const native = await loadNative();
    if (!native?.supportsOnDeviceRecognition() || !native.isRecognitionAvailable()) return null;
    const permission = await native.requestPermissionsAsync();
    if (!permission.granted) return null;
    let transcript: Transcript | null = null;
    let uri: string | null = null;
    let resolveEnd: () => void = () => {};
    const ended = new Promise<void>(resolve => { resolveEnd = resolve; });
    let finished = false;
    const finish = () => {
      finished = true;
      resolveEnd();
      onEnd?.();
    };
    const listeners = [
      native.addListener('start', allowRecordingHaptics),
      native.addListener('result', event => {
        const result = event.results[0];
        if (!result?.transcript) return;
        transcript = event.isFinal ? {
          text: result.transcript,
          words: result.segments.map(segment => ({
            text: segment.segment, confidence: normalizeLocalConfidence(segment.confidence),
          })),
          recognition: 'on_device',
        } : null;
        onTranscript(result.transcript);
      }),
      native.addListener('audioend', event => { uri = event.uri; }),
      native.addListener('end', finish),
    ];
    try {
      native.start({
        lang: 'en-US', interimResults: true, maxAlternatives: 1, requiresOnDeviceRecognition: true,
        contextualStrings: keyterms,
        iosVoiceProcessingEnabled: true,
        recordingOptions: { persist: saveAudio && native.supportsRecording() },
        iosCategory: { category: 'playAndRecord', mode: 'voiceChat', categoryOptions: ['defaultToSpeaker', 'allowBluetooth', 'mixWithOthers'] },
      });
    } catch (error) {
      listeners.forEach(listener => listener.remove());
      throw error;
    }
    return {
      async stop() {
        if (!finished) native.stop();
        let timeout: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([ended, new Promise<void>(resolve => { timeout = setTimeout(resolve, 2500); })]);
        clearTimeout(timeout);
        if (!finished) native.abort();
        listeners.forEach(listener => listener.remove());
        return { transcript, uri };
      },
    };
  },
};
