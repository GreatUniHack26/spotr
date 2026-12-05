import { hasLocalRecognition } from './local';
import type { PermissionKind, VoicePermission } from './permissions';

const unavailableKey = 'spotr.microphoneUnavailable.v1';
function rememberUnavailable(value: boolean) {
  try { if (value) localStorage.setItem(unavailableKey, 'true'); else localStorage.removeItem(unavailableKey); } catch { /* Storage can be disabled. */ }
}
function unresolvedPermission(): VoicePermission {
  try { if (localStorage.getItem(unavailableKey) === 'true') return { status: 'unavailable', canAskAgain: false }; } catch { /* Fall back to the permission probe. */ }
  return { status: 'undetermined', canAskAgain: true };
}

/** Browser capability/permission probe; acquired tracks are released before returning. */
export async function readVoicePermission(kind: PermissionKind, request = false): Promise<VoicePermission> {
  if (kind === 'speech') return { status: await hasLocalRecognition().catch(() => false) ? 'granted' : 'unavailable', canAskAgain: false };
  if (!navigator.mediaDevices?.getUserMedia) return { status: 'unavailable', canAskAgain: false };
  if (!request) {
    try {
      const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      if (result.state === 'prompt') return unresolvedPermission();
      rememberUnavailable(false);
      return { status: result.state, canAskAgain: false };
    } catch { return unresolvedPermission(); }
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    rememberUnavailable(false);
    try { return { status: 'granted', canAskAgain: false }; }
    finally { stream.getTracks().forEach(track => track.stop()); }
  } catch (error) {
    const denied = error instanceof DOMException && ['NotAllowedError', 'PermissionDeniedError'].includes(error.name);
    rememberUnavailable(!denied);
    return { status: denied ? 'denied' : 'unavailable', canAskAgain: false };
  }
}
