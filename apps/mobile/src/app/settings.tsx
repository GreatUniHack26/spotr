import { Link, Redirect } from 'expo-router';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { BackgroundListeningSettings } from '../native/BackgroundListeningSettings';
import { Back, Button, colors, Screen, s, Tabs } from '../ui/components';
import { VoicePicker } from '../ui/VoicePicker';
import { feedback, setHapticsEnabled } from '../ui/haptics';

export default function Settings() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading settings…</Text></Screen>;
  if (!app.preferences.onboarded) return <Redirect href="/onboarding" />;
  const locked = app.phase !== 'idle';
  const switchColors = { false: '#353538', true: colors.lime };
  return <Screen footer={<Tabs active="settings" />}>
    <Back label="Workout" />
    <Text style={s.title} accessibilityRole="header">Settings</Text>
    {app.phase === 'recording' && <Button label="Stop listening" onPress={() => { void app.stopVoice(); }} />}
    <View style={s.gap}>
      <View style={s.spread}><View style={{ flex: 1, gap: 4 }}><Text style={s.heading}>Sound feedback</Text><Text style={s.muted}>Confirmations, questions and a logged-set beep.</Text></View>
        <Switch value={app.preferences.feedbackEnabled} onValueChange={app.toggleFeedback} accessibilityLabel="Sound feedback" trackColor={switchColors} thumbColor={colors.text} /></View>
      {!!app.preferenceError && <Text accessibilityLiveRegion="polite" style={s.muted}>{app.preferenceError}</Text>}
    </View>
    <View style={s.spread}><Text style={s.heading}>Haptics</Text><Switch value={app.preferences.hapticsEnabled} accessibilityLabel="Haptic feedback" trackColor={switchColors} thumbColor={colors.text} onValueChange={value => { setHapticsEnabled(value); if (value) feedback('selection'); void app.updatePreferences({ hapticsEnabled: value }).then(saved => { if (!saved) setHapticsEnabled(app.preferences?.hapticsEnabled ?? true); }); }} /></View>
    <VoicePicker compact disabled={locked} />
    <View style={s.divider} />
    <View style={s.gap}>
      <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>ElevenLabs voice</Text>
        <Switch value={app.cloud} disabled={locked} onValueChange={app.setCloud} accessibilityLabel="Enable ElevenLabs voice" trackColor={switchColors} thumbColor={colors.text} /></View>
      <Text style={s.muted}>Optional cloud recognition and spoken feedback. While listening, audio is sent to ElevenLabs. On supported devices it streams; otherwise a recording is sent after you speak. Spoken feedback sends the reply text.</Text>
      <Text style={s.caption}>Off by default. Your workout log stays on this device. Cloud access and tester tokens are not saved between launches.</Text>
      {app.cloud && <>
        <Text style={s.muted} accessibilityLiveRegion="polite">{app.cloudIssue ?? 'Voice server ready. Your access token is checked when used.'}</Text>
        {!!app.endpoint && <TextInput style={s.input} placeholder="Tester access token" placeholderTextColor={colors.quiet}
          accessibilityLabel="Tester access token" secureTextEntry autoCapitalize="none" autoCorrect={false}
          value={app.token} onChangeText={app.setToken} editable={!locked} />}
      </>}
    </View>
    <View style={s.divider} />
    <View style={s.gap}>
      <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>Hands-free listening</Text>
        <Switch value={app.handsFree} onValueChange={app.setHandsFree} disabled={locked} accessibilityLabel="Enable hands-free listening" trackColor={switchColors} thumbColor={colors.text} /></View>
      <Text style={s.muted}>Start listening, then say “{app.wakePhrase}” before each command. Requires ElevenLabs and realtime microphone support in a native build or supported browser.</Text>
      <Text style={s.caption}>Audio streams before the wake phrase. Only commands after it are acted on.</Text>
      <BackgroundListeningSettings />
      <Text style={s.body}>Wake phrase</Text>
      <TextInput style={s.input} value={app.wakeInput} onChangeText={app.setWakeInput} maxLength={60} autoCorrect={false}
        autoCapitalize="none" accessibilityLabel="Wake phrase" editable={!locked} placeholderTextColor={colors.quiet} />
      <Button secondary label="Save wake phrase" disabled={locked || app.wakeInput.trim() === app.wakePhrase} onPress={() => { void app.saveWake(); }} />
      <Text style={s.caption}>Your wake phrase is saved on this device.</Text>
      <Text accessibilityLiveRegion="polite" style={s.muted}>{app.status}</Text>
    </View>
    <View style={s.divider} />
    <View style={s.gap}><Text style={s.heading}>Local by default.</Text>
      <Text style={s.muted}>No account or sync is connected here. Your log persists on this device; clearing app data or browser storage removes it. Microphone and speech permissions can be changed in your device settings.</Text>
      <Link href="/onboarding" style={StyleSheet.flatten([s.body, { paddingVertical: 14, minHeight: 44 }])}>See how spotr works  ↗</Link>
    </View>
  </Screen>;
}
