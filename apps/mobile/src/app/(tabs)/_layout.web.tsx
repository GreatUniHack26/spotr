import { Stack } from 'expo-router';

/** Internal browser preview keeps the accessible JavaScript tab control. */
export default function TabLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: '#000000' } }} />;
}
