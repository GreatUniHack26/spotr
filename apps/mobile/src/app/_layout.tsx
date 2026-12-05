import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import App from '../App';
import { LaunchScreen } from '../ui/LaunchScreen';

export default function RootLayout() {
  return <App>
    <StatusBar style="light" />
    <LaunchScreen><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'none' }} /></LaunchScreen>
  </App>;
}
