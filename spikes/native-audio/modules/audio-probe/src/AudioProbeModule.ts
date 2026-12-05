import { NativeModule, requireNativeModule } from 'expo';

import type { AudioProbeModuleEvents, PermissionState, ProbeStats } from './AudioProbe.types';

declare class AudioProbeModule extends NativeModule<AudioProbeModuleEvents> {
  getMicrophonePermission(): Promise<PermissionState>;
  /** iOS only; Android requests through PermissionsAndroid in JS. */
  requestMicrophonePermission(): Promise<PermissionState>;
  start(sessionId: string): Promise<{ sessionId: string; generation: number; logFile: string }>;
  stop(sessionId: string, reason: string): Promise<ProbeStats | { ignored: true; reason: string }>;
  snapshot(): Promise<ProbeStats>;
  injectLateCallback(sessionId: string, delayMs: number): Promise<void>;
  logDirectory(): Promise<string>;
}

export default requireNativeModule<AudioProbeModule>('AudioProbe');
