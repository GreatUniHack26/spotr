import { useContext, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';
import { NativeTabScene } from './NativeTabScene';

/** Native tab-bar insets include the floating UIKit bar, not just the home indicator. */
export function TabSceneInset({ children }: { children: ReactNode }) {
  const inTabs = useContext(NativeTabScene);
  return inTabs ? <SafeAreaView edges={{ bottom: true }} style={{ flex: 1 }}>{children}</SafeAreaView>
    : <View style={{ flex: 1 }}>{children}</View>;
}
