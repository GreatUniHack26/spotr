import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import App from '../App';

export default function RootLayout() {
  return <App>
    <StatusBar style="light" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'none' }} />
  </App>;
}
