import type { Parsed } from '@spotr/domain';

export type InputSource = 'manual' | 'voice';
export type ProxyStatus = 'ready' | 'not-configured' | 'unavailable';

export function cloudVoiceIssue(endpoint: string, token: string, status: ProxyStatus | null): string | null {
  if (!endpoint) return 'No voice service URL is configured in this build.';
  if (status === 'not-configured') return token
    ? 'The server API key or tester token is missing.'
    : 'The server API key or tester token is missing. A tester access token is also required here.';
  if (status === 'unavailable') return 'Cannot reach the voice service. Check your connection and toggle ElevenLabs to retry.';
  if (!token) return 'Enter the tester access token.';
  if (!status) return 'Checking the voice service.';
  return null;
}

export function confidenceLabel(source: InputSource, confidence: Parsed['confidence']): string {
  if (source === 'manual') return ' · typed (no STT confidence)';
  return Object.entries(confidence)
    .map(([metric, score]) => ` · ${metric}: ${score === null ? 'unknown' : `${Math.round(score)}%`}`).join('');
}
