import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import App from '../App';
import { MotionProvider } from '../ui/Motion';

export default function RootLayout() {
  return <App><MotionProvider>
    <StatusBar style="light" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'none' }} />
  </MotionProvider></App>;
}
