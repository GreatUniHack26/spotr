import type { Transcript } from '@spotr/domain';

export type Result = { transcript: Transcript | null; uri: string | null };
export interface Capture { stop(): Promise<Result> }
export type CaptureOptions = { saveAudio: boolean; keyterms?: string[]; onTranscript(text: string): void; onEnd?(): void };
export interface SpeechRecognizer { start(options: CaptureOptions): Promise<Capture | null> }

export function normalizeConfidence(probability: number): number | null {
  return Number.isFinite(probability) && probability >= 0 && probability <= 1 ? probability * 100 : null;
}

export function normalizeLocalConfidence(probability?: number): number | null {
  return probability !== undefined && probability > 0 && probability < 1 ? normalizeConfidence(probability) : null;
}

export class FallbackRecognizer {
  private readonly local: SpeechRecognizer;
  private readonly recorder: SpeechRecognizer;
  private readonly transcribe: (uri: string) => Promise<Transcript>;
  private readonly dispose: (uri: string) => void;
  private readonly needsFallback: (transcript: Transcript) => boolean;
  private readonly parallelCapture: boolean;

  constructor(
    local: SpeechRecognizer, recorder: SpeechRecognizer, transcribe: (uri: string) => Promise<Transcript>,
    dispose: (uri: string) => void, needsFallback: (transcript: Transcript) => boolean, parallelCapture: boolean,
  ) {
    this.local = local;
    this.recorder = recorder;
    this.transcribe = transcribe;
    this.dispose = dispose;
    this.needsFallback = needsFallback;
    this.parallelCapture = parallelCapture;
  }

  async start(options: CaptureOptions) {
    const local = await this.local.start(options).catch(() => null);
    let recording: Capture | null = null;
    try {
      recording = options.saveAudio && (!local || this.parallelCapture) ? await this.recorder.start(options) : null;
    } catch (error) {
      if (!local) throw error;
    }
    if (!local && !recording) return null;
    let stopping: Promise<Transcript | null> | undefined;
    return {
      stop: (cancel = false) => stopping ??= (async () => {
        const [primary, backup] = await Promise.allSettled([local?.stop(), recording?.stop()]);
        const result = primary.status === 'fulfilled' ? primary.value : undefined;
        const recorded = backup.status === 'fulfilled' ? backup.value : undefined;
        const uri = result?.uri ?? recorded?.uri;
        try {
          if (cancel) return null;
          if (options.saveAudio && uri && (!result?.transcript || this.needsFallback(result.transcript))) {
            try {
              return await this.transcribe(uri);
            } catch (error) {
              if (!result?.transcript) throw error;
            }
          }
          if (!result?.transcript && backup.status === 'rejected') throw backup.reason;
          return result?.transcript ?? null;
        } finally {
          for (const file of new Set([result?.uri, recorded?.uri])) if (file) this.dispose(file);
        }
      })(),
    };
  }
}
