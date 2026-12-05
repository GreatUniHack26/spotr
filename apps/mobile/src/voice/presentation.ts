import type { Parsed } from '@spotr/domain';

export type InputSource = 'manual' | 'voice';
export type ProxyStatus = 'ready' | 'not-configured' | 'unavailable';

export function cloudVoiceIssue(endpoint: string, status: ProxyStatus | null): string | null {
  if (!endpoint) return 'No voice service URL is configured in this build.';
  if (status === 'not-configured') return 'The cloud voice service is not configured yet.';
  if (status === 'unavailable') return 'Cannot reach the cloud voice service. Check your connection and try again.';
  if (!status) return 'Checking the voice service.';
  return null;
}

export function confidenceLabel(source: InputSource, confidence: Parsed['confidence']): string {
  if (source === 'manual') return ' · typed (no STT confidence)';
  return Object.entries(confidence)
    .map(([metric, score]) => ` · ${metric}: ${score === null ? 'unknown' : `${Math.round(score)}%`}`).join('');
}
