import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import App from '../App';
import { MotionProvider, useMotion } from '../ui/MotionProvider';
import { LaunchScreen } from '../ui/LaunchScreen';

export default function RootLayout() {
  return <App><MotionProvider>
    <StatusBar style="light" />
    <LaunchScreen><Routes /></LaunchScreen>
  </MotionProvider></App>;
}

function Routes() {
  const { reducedMotion } = useMotion();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: reducedMotion ? 'none' : 'fade' }} />;
}
