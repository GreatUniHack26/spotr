import type { Transcript } from '@spotr/domain';
import type { SpeechRecognizer } from './recognizer';

export type LocalContinuousOptions = {
  wakePhrase?: string;
  keyterms?: string[];
  silenceMs?: number;
  /** How long to keep trying to get the mic before giving up (default 5 s). */
  startupMs?: number;
  /** iOS 18+: keep one recognition running and use its per-sentence finals (no mic restarts). */
  segmentedFinals?: boolean;
  signal?: AbortSignal;
  isFeedbackPlaying?(): boolean;
  conversation?: {
    acceptSpeech(text: string, isFinal: boolean): boolean;
    command(transcript: Transcript): Transcript | null;
    /** True when a partial is already a whole command, so listening can stop sooner. */
    isComplete?(text: string): boolean;
    /** Removes Spotr's own words from the start of a sentence that overlapped its speech. */
    stripEcho?(text: string): string;
  };
  onCommand(transcript: Transcript): void;
  /** The mic is listening (true) or down and retrying (false). */
  onMicState?(up: boolean): void;
  /** Diagnostics for test builds. */
  log?(event: string, detail?: unknown): void;
};

export function createLocalContinuousRecognizer(_options: LocalContinuousOptions): SpeechRecognizer {
  return { async start() { return null; } };
}
