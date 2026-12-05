import { useEffect } from 'react';
import { AppRegistry } from 'react-native';
import { useWorkoutController } from '../workoutController';
import { publishBackgroundWorkout } from './backgroundWorkoutSnapshot';

function BackgroundWorkout() {
  const controller = useWorkoutController();
  useEffect(() => { publishBackgroundWorkout(controller); }, [controller]);
  return null;
}

AppRegistry.registerComponent('SpotrBackgroundWorkout', () => BackgroundWorkout);
