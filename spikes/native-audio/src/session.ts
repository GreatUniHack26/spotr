/**
 * Pure session-gating logic for the audio spike, kept free of React Native imports
 * so it can be unit-tested in Node.
 *
 * The native side already drops callbacks from an old generation. JS checks again,
 * because an event can be queued on the bridge before stop() returns. Both layers
 * must agree before a speech segment counts as delivered.
 */
export type Envelope = { sessionId: string; generation: number; nativeTime: number };

export type DeliveryRecord = {
  sessionId: string;
  receivedAt: number;
  delayMs: number;
  appState: string;
  synthetic: boolean;
};

export class SessionGate {
  private active: { sessionId: string; generation: number | null } | null = null;
  readonly delivered: DeliveryRecord[] = [];
  rejected = 0;

  get sessionId(): string | null {
    return this.active?.sessionId ?? null;
  }

  /**
   * Open the gate for a session. Call it before native start() resolves, without a
   * generation, so the first events aren't rejected. The gate then adopts the
   * generation of the first matching event; later mismatches are rejected.
   */
  begin(sessionId: string, generation: number | null = null): void {
    this.active = { sessionId, generation };
  }

  end(): void {
    this.active = null;
  }

  /** Returns true only for events from the current session and native generation. */
  accept(event: Envelope): boolean {
    const active = this.active;
    const ok = active !== null
      && event.sessionId === active.sessionId
      && (active.generation === null || event.generation === active.generation);
    if (!ok) {
      this.rejected += 1;
      return false;
    }
    active.generation ??= event.generation;
    return true;
  }

  recordSpeech(event: Envelope & { synthetic?: boolean }, appState: string, now: number): boolean {
    if (!this.accept(event)) return false;
    this.delivered.push({
      sessionId: event.sessionId,
      receivedAt: now,
      delayMs: Math.max(0, Math.round(now - event.nativeTime)),
      appState,
      synthetic: Boolean(event.synthetic),
    });
    return true;
  }

  /** Count of real (non-synthetic) segments that reached JS while not in the foreground. */
  backgroundDeliveries(): number {
    return this.delivered.filter((d) => !d.synthetic && d.appState !== 'active').length;
  }
}

/** Random session ID. Not security-sensitive; it only needs to be unique per run. */
export function newSessionId(random: () => number = Math.random, now: number = Date.now()): string {
  const hex = (n: number) => Math.floor(random() * 16 ** n).toString(16).padStart(n, '0');
  return `${now.toString(16)}-${hex(8)}-${hex(8)}`;
}

/** Gate used in the evidence summary: capture coverage while locked for the agreed duration. */
export function evaluateRun(stats: { elapsedSeconds: number; coverage: number; maxGapMs: number },
  targetSeconds = 7200): 'pass' | 'fail' | 'incomplete' {
  if (stats.elapsedSeconds < targetSeconds) return 'incomplete';
  return stats.coverage >= 0.99 && stats.maxGapMs <= 2000 ? 'pass' : 'fail';
}
