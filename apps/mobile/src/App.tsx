import { router } from 'expo-router';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { getBackgroundWorkoutSnapshot, subscribeBackgroundWorkout } from './native/backgroundWorkoutSnapshot';
import { hasHeadlessWorkoutRoot } from './native/useWorkoutNative';
import { useWorkoutController } from './workoutController';

const WorkoutContext = createContext<ReturnType<typeof useWorkoutController> | null>(null);

export default function App({ children }: { children: ReactNode }) {
  const [backgroundOwner, setBackgroundOwner] = useState<boolean | null>(Platform.OS === 'ios' ? null : false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    void hasHeadlessWorkoutRoot().then(
      value => { if (active) setBackgroundOwner(value); },
      () => { if (active) setBackgroundOwner(false); },
    );
    return () => { active = false; };
  }, []);
  if (backgroundOwner === null) return null;
  return backgroundOwner ? <BackgroundProvider>{children}</BackgroundProvider> : <ScreenProvider>{children}</ScreenProvider>;
}

function ScreenProvider({ children }: { children: ReactNode }) {
  const controller = useWorkoutController(() => router.navigate('/voice'));
  return <WorkoutContext.Provider value={controller}>{children}</WorkoutContext.Provider>;
}

function BackgroundProvider({ children }: { children: ReactNode }) {
  const controller = useSyncExternalStore(subscribeBackgroundWorkout, getBackgroundWorkoutSnapshot);
  return controller && <WorkoutContext.Provider value={controller}>{children}</WorkoutContext.Provider>;
}

export function useWorkout() {
  const value = useContext(WorkoutContext);
  if (!value) throw new Error('Workout screens must be inside the app provider.');
  return value;
}
