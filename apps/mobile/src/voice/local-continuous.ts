import type { Transcript } from '@spotr/domain';
import type { SpeechRecognizer } from './recognizer';

export type LocalContinuousOptions = {
  wakePhrase?: string;
  silenceMs?: number;
  signal?: AbortSignal;
  isFeedbackPlaying?(): boolean;
  onCommand(transcript: Transcript): void;
};

export function createLocalContinuousRecognizer(_options: LocalContinuousOptions): SpeechRecognizer {
  return { async start() { return null; } };
}
