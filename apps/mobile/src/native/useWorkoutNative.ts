import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Projection } from '@spotr/domain';
import { observeForegroundWorkoutShortcut } from './foregroundWorkoutShortcut';
import { parseSiriCommand, type SiriCommand } from './siriCommands';
import { workoutActivity } from './workoutActivity';
import type { WeightUnit } from '../workoutPresentation';

type ActivityData = NonNullable<ReturnType<typeof workoutActivity>>;

export type WorkoutNativeOptions = {
  state: Projection | null;
  weightUnit?: WeightUnit;
  phase: 'idle' | 'starting' | 'recording' | 'busy';
  listeningSessionStarted: boolean;
  shortcutReady: boolean;
  shortcutBlockedByActivation: boolean;
  onStartWorkoutIntent(): void | Promise<void>;
  onBackgroundWorkoutIntent?(
    prepare: (activity: ActivityData) => Promise<boolean>,
    complete: (recording: boolean) => Promise<boolean>,
  ): Promise<void>;
  siriReady?: boolean;
  onSiriCommand?(command: SiriCommand): Promise<string>;
  stopListening(): void | Promise<void>;
  stopFeedback(): void;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<{
  addListener(name: 'onStartWorkoutIntent' | 'onBackgroundWorkoutIntent' | 'onAudioPlaybackInterrupted' | 'onSiriCommand', notify: () => void): { remove(): void };
  consumeStartWorkoutIntent(): Promise<boolean>;
  hasHeadlessWorkoutRoot?(): Promise<boolean>;
  consumeBackgroundWorkoutIntent?(): Promise<string | null>;
  prepareBackgroundWorkout?(id: string, activity: ActivityData): Promise<boolean>;
  completeBackgroundWorkout?(id: string, recording: boolean): Promise<boolean>;
  takeSiriCommand?(): Promise<string | null>;
  completeSiriCommand?(id: string, reply: string): Promise<boolean>;
  syncLiveActivity(data: ReturnType<typeof workoutActivity>): Promise<void>;
}>('SpotrWorkout') : null;

export function hasHeadlessWorkoutRoot() {
  return native?.hasHeadlessWorkoutRoot?.() ?? Promise.resolve(false);
}

export function useWorkoutNative(options: WorkoutNativeOptions) {
  const current = useRef(options);
  const previousActiveSession = useRef<string | undefined>(undefined);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => { current.current = options; });
  const active = options.state?.workout.status === 'active' && !options.state.archived ? options.state.streamId : undefined;
  const activeListening = options.listeningSessionStarted && options.phase !== 'idle';
  const listening = options.phase === 'recording' ? 'Listening' : options.phase === 'starting' ? 'Connecting' : 'Processing';
  const data = JSON.stringify(activeListening ? workoutActivity(options.state, listening, options.weightUnit) : null);

  useEffect(() => {
    const listener = native?.addListener('onAudioPlaybackInterrupted', () => current.current.stopFeedback());
    return () => listener?.remove();
  }, []);

  useEffect(() => {
    if (!native) return;
    const listener = AppState.addEventListener('change', status => {
      setForeground(status === 'active');
      const { phase, state, listeningSessionStarted, stopListening } = current.current;
      const hasWorkout = state?.workout.status === 'active' && !state.archived;
      if (status === 'background' && phase !== 'idle' && !(hasWorkout && listeningSessionStarted)) {
        void Promise.resolve(stopListening()).catch(() => {});
      }
    });
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!native) return;
    const previous = previousActiveSession.current;
    previousActiveSession.current = activeListening ? active : undefined;
    if (previous && previous !== active && activeListening) {
      void Promise.resolve(current.current.stopListening()).catch(() => {});
    }
  }, [active, activeListening]);

  useEffect(() => {
    void native?.syncLiveActivity(JSON.parse(data)).catch(() => {});
  }, [data, foreground]);

  const shortcutMode = options.shortcutBlockedByActivation ? 'discard' : options.shortcutReady && foreground ? 'start' : 'wait';
  useEffect(() => {
    if (!native) return;
    return observeForegroundWorkoutShortcut(native, shortcutMode, () => {
      if (current.current.shortcutReady) return current.current.onStartWorkoutIntent();
    });
  }, [shortcutMode]);

  useEffect(() => {
    if (!native?.consumeBackgroundWorkoutIntent || !options.shortcutReady) return;
    const bridge = native;
    async function consume() {
      const id = await bridge.consumeBackgroundWorkoutIntent?.();
      if (!id) return;
      const start = current.current.onBackgroundWorkoutIntent;
      const complete = (recording: boolean) => bridge.completeBackgroundWorkout?.(id, recording) ?? Promise.resolve(false);
      try {
        if (start) await start(data => bridge.prepareBackgroundWorkout?.(id, data) ?? Promise.resolve(false), complete);
        else await complete(false);
      } catch {
        await complete(false);
      }
    }
    const notify = () => { void consume().catch(() => {}); };
    const listener = bridge.addListener('onBackgroundWorkoutIntent', notify);
    notify();
    return () => listener.remove();
  }, [options.shortcutReady]);
  useEffect(() => {
    if (!native?.takeSiriCommand || !options.siriReady) return;
    const bridge = native;
    let draining = false;
    let again = false;
    async function drain() {
      if (draining) { again = true; return; }
      draining = true;
      try {
        do {
          again = false;
          for (let payload = await bridge.takeSiriCommand?.(); payload; payload = await bridge.takeSiriCommand?.()) {
            const command = parseSiriCommand(payload);
            const id = command?.id ?? siriCommandId(payload);
            if (!id) continue;
            let reply: string;
            try {
              reply = command ? await current.current.onSiriCommand?.(command) ?? 'Open Spotr and try again.'
                : 'Spotr couldn’t read that request.';
            } catch (error) {
              reply = error instanceof Error ? error.message : 'Something went wrong.';
            }
            await bridge.completeSiriCommand?.(id, reply);
          }
        } while (again);
      } finally { draining = false; }
    }
    const notify = () => { void drain().catch(() => {}); };
    const listener = bridge.addListener('onSiriCommand', notify);
    notify();
    return () => listener.remove();
  }, [options.siriReady]);
}

function siriCommandId(payload: string) {
  try {
    const value: unknown = JSON.parse(payload);
    return value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string'
      ? (value as { id: string }).id : null;
  } catch { return null; }
}
