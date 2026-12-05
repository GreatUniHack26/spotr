import type { Parsed } from '@spotr/domain';

export type InputSource = 'manual' | 'voice';

export function confidenceLabel(source: InputSource, confidence: Parsed['confidence']): string {
  if (source === 'manual') return ' · typed (no STT confidence)';
  return Object.entries(confidence)
    .map(([metric, score]) => ` · ${metric}: ${score === null ? 'unknown' : `${Math.round(score)}%`}`).join('');
}
