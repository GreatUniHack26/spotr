import { Link, Redirect } from 'expo-router';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { BackgroundListeningSettings } from '../native/BackgroundListeningSettings';
import { restDurations } from '../restTimer';
import { Back, Button, colors, Screen, s, Tabs } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';

export default function Settings() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading settings…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  const locked = app.phase !== 'idle';
  const switchColors = { false: '#353538', true: colors.lime };
  return <Screen footer={<Tabs active="settings" />}>
    <Back label="Workout" />
    <Text style={s.title} accessibilityRole="header">Settings</Text>
    {app.phase === 'recording' && <Button label={app.cloudWakeListening ? 'Stop cloud listening' : 'Stop listening'} onPress={() => { void app.stopVoice(); }} />}
    <View style={s.gap}>
      <View style={s.spread}><View style={{ flex: 1, gap: 4 }}><Text style={s.heading}>Sound feedback</Text><Text style={s.muted}>Voice feedback and the rest timer chime.</Text></View>
        <Switch value={app.preferences.feedbackEnabled} onValueChange={app.toggleFeedback} accessibilityLabel="Sound feedback" trackColor={switchColors} thumbColor={colors.text} /></View>
      {!!app.preferenceError && <Text accessibilityLiveRegion="polite" style={s.muted}>{app.preferenceError}</Text>}
    </View>
    <View style={s.divider} />
    <View style={s.gap}>
      <Text style={s.heading}>Rest timer</Text>
      <Text style={s.muted}>Default for exercises without their own rest time.</Text>
      <View style={s.row}>
        {restDurations.map(seconds => {
          const selected = app.preferences?.restSeconds === seconds;
          return <Pressable key={seconds} accessibilityRole="button" accessibilityLabel={`Default rest: ${seconds} seconds`}
            accessibilityState={{ selected }} onPress={() => { void app.updatePreferences({ restSeconds: seconds }); }}
            style={({ pressed }) => [s.button, styles.duration, !selected && s.secondaryButton, pressed && s.pressed]}>
            <Text style={[s.buttonText, !selected && s.secondaryButtonText]}>{seconds}s</Text>
          </Pressable>;
        })}
      </View>
    </View>
    <View style={s.divider} />
    <View style={s.gap}>
      <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>ElevenLabs voice</Text>
        <Switch value={app.cloud} disabled={locked} onValueChange={app.setCloud} accessibilityLabel="Enable ElevenLabs voice" trackColor={switchColors} thumbColor={colors.text} /></View>
      <Text style={s.muted}>ElevenLabs speaks prompts and backs up on-device recognition. If it handles hands-free recognition, audio streams while listening. Push-to-talk may send a recording when on-device recognition is unavailable or unsure.</Text>
      <Text style={s.caption}>On by default. Turn it off to keep speech recognition on-device. Your workout log stays on this device.</Text>
      {app.cloud && <Text style={s.muted} accessibilityLiveRegion="polite">{app.cloudIssue ?? 'Cloud voice is ready.'}</Text>}
    </View>
    <View style={s.divider} />
    <View style={s.gap}>
      <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>Hands-free listening</Text>
        <Switch value={app.handsFree} onValueChange={app.setHandsFree} disabled={locked} accessibilityLabel="Enable hands-free listening" trackColor={switchColors} thumbColor={colors.text} /></View>
      <Text style={s.muted}>Listening starts with a workout. Say “{app.wakePhrase}” to start a conversation, then speak naturally without repeating it. Spotr tries on-device speech first, then ElevenLabs if enabled and supported.</Text>
      <Text style={s.caption}>Wake detection stays on-device when supported. If your device has no on-device recognizer, cloud listening shows a streaming indicator and sends audio before the wake phrase.</Text>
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
    <Text style={s.caption}>spotr · Built around your workout.</Text>
  </Screen>;
}

const styles = StyleSheet.create({
  duration: { flex: 1, minHeight: 44, paddingHorizontal: 8, paddingVertical: 10 },
});
