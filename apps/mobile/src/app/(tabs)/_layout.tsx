import { NativeTabs } from 'expo-router/native-tabs';
import { NativeTabScene } from '../../ui/NativeTabScene';
import { colors } from '../../ui/colors';

/** UIKit owns the iOS 26 Liquid Glass material, symbols and press-and-drag gesture. */
export default function TabLayout() {
  return <NativeTabScene value><NativeTabs tintColor={colors.lime} minimizeBehavior="never"
    iconColor={{ default: colors.muted, selected: colors.lime }}
    labelStyle={{ default: { color: colors.muted }, selected: { color: colors.lime } }}>
    <NativeTabs.Trigger name="(workout)" disableAutomaticContentInsets>
      <NativeTabs.Trigger.Icon sf={{ default: 'dumbbell', selected: 'dumbbell.fill' }} md="fitness_center" />
      <NativeTabs.Trigger.Label>Workout</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(profile)" disableAutomaticContentInsets>
      <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="settings" disableAutomaticContentInsets>
      <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} md="settings" />
      <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>
  </NativeTabs></NativeTabScene>;
}
