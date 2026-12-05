type Snapshot = { playing: string | null; error: string };
type Engine = { stop: () => Promise<unknown>; prepare: (identifier: string | null) => Promise<string | null | void>; speak: (identifier: string | null, done: () => void, failed: () => void) => void };

/** Own only preview utterances; leaving Settings must not stop an unrelated voice prompt. */
export class VoicePreview {
  private generation = 0;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = { playing: null, error: '' };
  private engine: Engine;
  constructor(engine: Engine) { this.engine = engine; }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(patch: Partial<Snapshot>) { this.snapshot = { ...this.snapshot, ...patch }; this.listeners.forEach(listener => listener()); }
  cancel() {
    this.generation++;
    if (this.snapshot.playing) void this.engine.stop().catch(() => {});
    this.update({ playing: null });
  }
  dispose() { this.listeners.clear(); this.cancel(); }
  async play(identifier: string | null) {
    const key = identifier ?? 'system';
    if (this.snapshot.playing === key) { this.cancel(); return; }
    const version = ++this.generation;
    this.update({ playing: key, error: '' });
    try {
      await this.engine.stop();
      const resolved = await this.engine.prepare(identifier);
      if (version !== this.generation) return;
      const done = () => { if (version === this.generation) this.update({ playing: null }); };
      const failed = () => { if (version === this.generation) this.update({ playing: null, error: 'Could not play this voice. Try another voice.' }); };
      this.engine.speak(resolved === undefined ? identifier : resolved, done, failed);
    } catch { if (version === this.generation) this.update({ playing: null, error: 'Could not play this voice.' }); }
  }
}
