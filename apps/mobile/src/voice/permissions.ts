import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { loadNative } from './local';

export type PermissionKind = 'microphone' | 'speech';
export type VoicePermission = { status: 'undetermined' | 'granted' | 'denied' | 'unavailable'; canAskAgain: boolean };

/** Permission-only: never starts capture or enables cloud audio. */
export async function readVoicePermission(kind: PermissionKind, request = false): Promise<VoicePermission> {
  try {
    const native = kind === 'speech' ? await loadNative() : null;
    if (kind === 'speech' && (!native?.supportsOnDeviceRecognition() || !native.isRecognitionAvailable())) return { status: 'unavailable', canAskAgain: false };
    const result = kind === 'microphone'
      ? await (request ? requestRecordingPermissionsAsync() : getRecordingPermissionsAsync())
      : await (request ? native?.requestSpeechRecognizerPermissionsAsync() : native?.getSpeechRecognizerPermissionsAsync());
    if (!result) return { status: 'unavailable', canAskAgain: false };
    return { status: result.granted ? 'granted' : result.status === 'undetermined' ? 'undetermined' : 'denied', canAskAgain: result.canAskAgain };
  } catch { return { status: 'unavailable', canAskAgain: false }; }
}
