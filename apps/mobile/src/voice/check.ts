import { defaultExerciseCatalogue, parseCommandResult, type Metrics } from '@spotr/domain';
import type { Capture, SpeechRecognizer } from './recognizer';

export type VoiceCheckResult = { text: string; exercise: string; metrics: Metrics };
type Snapshot = { phase: 'idle' | 'starting' | 'listening' | 'checking' | 'passed' | 'failed'; text: string; result: VoiceCheckResult | null; error: string };

export function checkTranscript(text: string, unit: 'kg' | 'lb'): VoiceCheckResult | null {
  const parsed = parseCommandResult({ text }, defaultExerciseCatalogue, unit);
  if (!parsed || !('intent' in parsed) || parsed.intent.kind !== 'log') return null;
  const { exercise, metrics } = parsed.intent;
  if (!exercise || !metrics.weight || metrics.reps === undefined || parsed.exerciseNeedsConfirmation) return null;
  return { text, exercise: exercise.name, metrics };
}

/** A disposable microphone check. It never touches the live workout or saves audio. */
export class VoiceCheckSession {
  private capture: Capture | null = null;
  private generation = 0;
  private disposed = false;
  private endRequested = false;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private recognizer: SpeechRecognizer;
  private unit: 'kg' | 'lb';
  private verified: (result: VoiceCheckResult | null) => void;
  constructor(recognizer: SpeechRecognizer, unit: 'kg' | 'lb', verified: (result: VoiceCheckResult | null) => void, initial: VoiceCheckResult | null = null) {
    this.recognizer = recognizer; this.unit = unit; this.verified = verified;
    this.snapshot = { phase: initial ? 'passed' : 'idle', text: initial?.text ?? '', result: initial, error: '' };
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.disposed = false; this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(patch: Partial<Snapshot>) {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach(listener => listener());
  }
  async start(beforeStart?: () => Promise<unknown>) {
    if (this.disposed || ['starting', 'listening', 'checking'].includes(this.snapshot.phase)) return;
    const generation = ++this.generation;
    this.endRequested = false;
    this.verified(null);
    this.update({ phase: 'starting', text: '', result: null, error: '' });
    try {
      await beforeStart?.();
      if (generation !== this.generation || this.disposed) return;
      const capture = await this.recognizer.start({ saveAudio: false,
        onTranscript: text => { if (generation === this.generation) this.update({ text }); },
        onEnd: () => { if (generation === this.generation) { this.endRequested = true; void this.stop(); } },
      });
      if (generation !== this.generation || this.disposed) { await capture?.stop(); return; }
      if (!capture) { this.update({ phase: 'failed', error: 'Voice could not start. Check microphone and speech permissions.' }); return; }
      this.capture = capture;
      this.update({ phase: 'listening' });
      if (this.endRequested) await this.stop();
    } catch {
      if (generation === this.generation) this.update({ phase: 'failed', error: 'Voice could not start. You can retry or continue without voice.' });
    }
  }
  async stop() {
    const capture = this.capture;
    if (!capture) return;
    this.capture = null;
    const generation = this.generation;
    this.update({ phase: 'checking' });
    try {
      const { transcript } = await capture.stop();
      if (generation !== this.generation || this.disposed) return;
      const result = transcript?.text ? checkTranscript(transcript.text, this.unit) : null;
      this.generation++;
      if (result) { this.verified(result); this.update({ phase: 'passed', result, text: result.text, error: '' }); }
      else this.update({ phase: 'failed', text: transcript?.text ?? '', error: transcript?.text ? 'Try the exercise, weight and reps together, as in the example.' : 'No speech was heard. Try again when you’re ready.' });
    } catch {
      if (generation === this.generation) this.update({ phase: 'failed', error: 'Could not finish the voice check. Try again.' });
    }
  }
  dispose() {
    this.disposed = true;
    this.generation++;
    const capture = this.capture;
    this.capture = null;
    this.listeners.clear();
    void capture?.stop().catch(() => {});
  }
}
