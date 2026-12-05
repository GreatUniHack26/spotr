import { hasLocalRecognition } from './local';
import type { PermissionKind, VoicePermission } from './permissions';

/** Browser capability/permission probe; acquired tracks are released before returning. */
export async function readVoicePermission(kind: PermissionKind, request = false): Promise<VoicePermission> {
  if (kind === 'speech') return { status: await hasLocalRecognition().catch(() => false) ? 'granted' : 'unavailable', canAskAgain: false };
  if (!navigator.mediaDevices?.getUserMedia) return { status: 'unavailable', canAskAgain: false };
  if (!request) {
    try {
      const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      return { status: result.state === 'prompt' ? 'undetermined' : result.state, canAskAgain: result.state === 'prompt' };
    } catch { return { status: 'undetermined', canAskAgain: true }; }
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try { return { status: 'granted', canAskAgain: false }; }
    finally { stream.getTracks().forEach(track => track.stop()); }
  } catch (error) {
    const denied = error instanceof DOMException && ['NotAllowedError', 'PermissionDeniedError'].includes(error.name);
    return { status: denied ? 'denied' : 'unavailable', canAskAgain: false };
  }
}
