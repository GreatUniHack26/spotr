import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Projection } from '@spotr/domain';
import { workoutActivity } from './workoutActivity';

export type WorkoutNativeOptions = {
  state: Projection | null;
  phase: 'idle' | 'starting' | 'recording' | 'busy';
  listeningSessionStarted: boolean;
  shortcutReady: boolean;
  onStartWorkoutIntent(): void | Promise<void>;
  stopListening(): void | Promise<void>;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<{
  addListener(name: 'onStartWorkoutIntent', notify: () => void): { remove(): void };
  consumeStartWorkoutIntent(): Promise<boolean>;
  syncLiveActivity(data: ReturnType<typeof workoutActivity>): Promise<void>;
}>('SpotrWorkout') : null;

export function useWorkoutNative(options: WorkoutNativeOptions) {
  const current = useRef(options);
  const previousActiveSession = useRef<string | undefined>(undefined);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => { current.current = options; });
  const active = options.state?.workout.status === 'active' && !options.state.archived ? options.state.streamId : undefined;
  const activeListening = options.listeningSessionStarted && options.phase !== 'idle';
  const listening = options.phase === 'recording' ? 'Listening' : options.phase === 'starting' ? 'Connecting' : 'Processing';
  const data = JSON.stringify(activeListening ? workoutActivity(options.state, listening) : null);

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

  useEffect(() => {
    if (!native || !options.shortcutReady || !foreground) return;
    function consume() {
      void native?.consumeStartWorkoutIntent().then(requested => {
        if (requested) return current.current.onStartWorkoutIntent();
      }).catch(() => {});
    }
    const listener = native.addListener('onStartWorkoutIntent', consume);
    consume();
    return () => listener.remove();
  }, [options.shortcutReady, foreground]);
}
