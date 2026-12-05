import type { Transcript } from '@spotr/domain';
import type { SpeechRecognizer } from './recognizer';

export type LocalContinuousOptions = {
  wakePhrase?: string;
  keyterms?: string[];
  silenceMs?: number;
  signal?: AbortSignal;
  isFeedbackPlaying?(): boolean;
  conversation?: {
    acceptSpeech(text: string, isFinal: boolean): boolean;
    command(transcript: Transcript): Transcript | null;
    /** True when a partial is already a whole command, so listening can stop sooner. */
    isComplete?(text: string): boolean;
  };
  onCommand(transcript: Transcript): void;
};

export function createLocalContinuousRecognizer(_options: LocalContinuousOptions): SpeechRecognizer {
  return { async start() { return null; } };
}
