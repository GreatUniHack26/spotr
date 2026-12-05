import { File, Paths } from 'expo-file-system';

/**
 * Voice diagnostics for test builds made with EXPO_PUBLIC_VOICE_DEBUG=1: a line per event in
 * Documents/voice-debug.log, readable over USB with `xcrun devicectl device copy from`.
 * Off (a no-op) in every other build. Logs events and short command text, never audio.
 */
const enabled = process.env.EXPO_PUBLIC_VOICE_DEBUG === '1';
const maxBytes = 200_000;
let pending: string[] = [];
let scheduled = false;

export function voiceLog(event: string, detail?: unknown) {
  if (!enabled) return;
  let extra = '';
  try { extra = detail === undefined ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`; } catch { /* unserialisable */ }
  pending.push(`${new Date().toISOString()} ${event}${extra}`);
  if (scheduled) return;
  scheduled = true;
  setTimeout(flush, 250);
}

function flush() {
  scheduled = false;
  const lines = pending;
  pending = [];
  try {
    const file = new File(Paths.document, 'voice-debug.log');
    const previous = file.exists ? file.textSync() : '';
    const next = `${previous}${lines.join('\n')}\n`;
    file.write(next.length > maxBytes ? next.slice(next.length - maxBytes) : next);
  } catch { /* Diagnostics must never break voice. */ }
}
