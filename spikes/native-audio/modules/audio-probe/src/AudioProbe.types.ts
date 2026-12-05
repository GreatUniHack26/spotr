export type PermissionState = 'granted' | 'denied' | 'undetermined';

/** Fields every native event carries so JS can reject events from an old session. */
export type ProbeEnvelope = {
  sessionId: string;
  generation: number;
  /** Native wall-clock emit time in ms; compare with JS receipt to see delivery delay. */
  nativeTime: number;
};

export type ProbeStats = {
  running: boolean;
  elapsedSeconds: number;
  capturedSeconds: number;
  coverage: number;
  buffers: number;
  gaps: number;
  maxGapMs: number;
  stalls: number;
  interruptions: number;
  restarts: number;
  routeChanges: number;
  speechSegments: number;
  staleDropped: number;
  avgDb: number;
  peakDb: number;
  interrupted: boolean;
  appState: string;
  locked: boolean;
  batteryLevel: number;
  batteryState: string;
  thermal: string | number;
  route: string;
};

export type StateEvent = ProbeEnvelope & {
  state: string;
  appState: string;
  locked: boolean;
  [key: string]: unknown;
};

export type SpeechEvent = ProbeEnvelope & {
  synthetic: boolean;
  durationMs: number;
  peakDb: number;
  appState?: string;
  locked?: boolean;
};

export type AudioProbeModuleEvents = {
  onState: (event: StateEvent) => void;
  onStats: (event: ProbeEnvelope & ProbeStats) => void;
  onSpeech: (event: SpeechEvent) => void;
};
