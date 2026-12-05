import { voiceLog } from '../voice/debugLog';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Projection } from '@spotr/domain';
import { observeForegroundWorkoutShortcut } from './foregroundWorkoutShortcut';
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
  /** Spotr takes speech without the wake phrase right now (it's awake). */
  conversationActive?: boolean;
  /** False while the mic is down and retrying. */
  micUp?: boolean;
  /** True while the user switches workouts by voice: listening carries on into the new one. */
  switchingWorkout?(): boolean;
  onStartWorkoutIntent(): void | Promise<void>;
  onBackgroundWorkoutIntent?(
    prepare: (activity: ActivityData) => Promise<boolean>,
    complete: (recording: boolean) => Promise<boolean>,
  ): Promise<void>;
  stopListening(): void | Promise<void>;
  stopFeedback(): void;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<{
  addListener(name: 'onStartWorkoutIntent' | 'onBackgroundWorkoutIntent' | 'onAudioPlaybackInterrupted', notify: () => void): { remove(): void };
  consumeStartWorkoutIntent(): Promise<boolean>;
  hasHeadlessWorkoutRoot?(): Promise<boolean>;
  consumeBackgroundWorkoutIntent?(): Promise<string | null>;
  prepareBackgroundWorkout?(id: string, activity: ActivityData): Promise<boolean>;
  completeBackgroundWorkout?(id: string, recording: boolean): Promise<boolean>;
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
  // On the lock screen: "Listening" while Spotr is awake, "Say Spotter" while it waits for the wake word.
  const listening = options.phase === 'recording'
    ? options.micUp === false ? 'Mic paused – open Spotr' : options.conversationActive ? 'Listening' : 'Say “Spotter”'
    : options.phase === 'starting' ? 'Connecting'
    : activeListening ? 'Processing' : 'Paused';
  // The Live Activity stays for the whole workout, not just while the mic is on: if listening
  // drops (a call, Siri, a lost route) the workout is still on the lock screen, marked Paused.
  const data = JSON.stringify(activeListening || active ? workoutActivity(options.state, listening, options.weightUnit) : null);

  useEffect(() => {
    const listener = native?.addListener('onAudioPlaybackInterrupted', () => {
      voiceLog('audioInterrupted');
      current.current.stopFeedback();
    });
    return () => listener?.remove();
  }, []);

  useEffect(() => {
    if (!native) return;
    const listener = AppState.addEventListener('change', status => {
      voiceLog('appState', { status, phase: current.current.phase, listening: current.current.listeningSessionStarted });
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
    if (previous && previous !== active && activeListening && !current.current.switchingWorkout?.()) {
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
}
