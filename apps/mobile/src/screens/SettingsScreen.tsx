import { Link, Redirect } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { BackgroundListeningSettings } from '../native/BackgroundListeningSettings';
import { restDurations } from '../restTimer';
import { Button, colors, Screen, s, Tabs } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';
import { surfaces } from '../ui/surfaces';

export default function SettingsScreen() {
  const app = useWorkout();
  const [advanced, setAdvanced] = useState(false);
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading settings…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  const locked = app.phase !== 'idle';
  return <Screen voiceOverlay footer={<Tabs active="settings" />}>
    <Text style={s.title} accessibilityRole="header">Settings</Text>
    {app.phase === 'recording' && <Button label="Stop listening" onPress={() => { void app.stopVoice(); }} />}
    {!!app.preferenceError && <Text role="alert" style={styles.error}>{app.preferenceError}</Text>}

    <Section title="Workout">
      <View style={styles.card}>
        <View style={styles.field}>
          <Text style={styles.label}>Weight unit</Text>
          <View role="radiogroup" accessibilityLabel="Weight unit" style={styles.segments}>
            {(['kg', 'lb'] as const).map(unit => <Choice key={unit} label={unit} selected={app.preferences?.weightUnit === unit}
              onPress={() => { void app.updatePreferences({ weightUnit: unit }); }} />)}
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.field}>
          <View style={styles.field}><Text style={styles.label}>Default rest</Text><Text style={styles.detail}>Used when an exercise has no rest time set.</Text></View>
          <View role="radiogroup" accessibilityLabel="Default rest" style={styles.segments}>
            {restDurations.map(seconds => <Choice key={seconds} label={seconds === 60 ? '1 min' : seconds === 120 ? '2 min' : '90 sec'}
              accessibilityLabel={`Default rest: ${seconds} seconds`} selected={app.preferences?.restSeconds === seconds}
              onPress={() => { void app.updatePreferences({ restSeconds: seconds }); }} />)}
          </View>
        </View>
      </View>
    </Section>

    <Section title="Voice">
      <View style={styles.card}>
        <Toggle title="Hands-free" detail="Say your wake phrase after starting listening." value={app.handsFree}
          disabled={locked} onValueChange={app.setHandsFree} accessibilityLabel="Enable hands-free listening" />
        <View style={styles.divider} />
        <View style={styles.field}>
          <Text style={styles.label}>Wake phrase</Text>
          <TextInput style={s.input} value={app.wakeInput} onChangeText={app.setWakeInput} maxLength={60} autoCorrect={false}
            autoCapitalize="none" accessibilityLabel="Wake phrase" editable={!locked} placeholderTextColor={colors.quiet} />
          <Button secondary label="Save wake phrase" disabled={locked || app.wakeInput.trim() === app.wakePhrase} onPress={() => { void app.saveWake(); }} />
        </View>
        {app.handsFree && <><View style={styles.divider} /><BackgroundListeningSettings /></>}
        <Text style={styles.detail}>The microphone stays off until you start listening.</Text>
      </View>

      <View style={styles.card}>
        <Toggle title="Cloud backup" detail="ElevenLabs speech recognition" value={app.cloud} disabled={locked}
          onValueChange={app.setCloud} accessibilityLabel="Enable ElevenLabs voice" />
        <Text style={styles.detail}>{app.cloud
          ? 'Audio is sent to ElevenLabs while cloud listening is active, including before the wake phrase. Your workout log stays on this device.'
          : 'Spotr uses on-device speech first. Cloud backup is optional.'}</Text>
        {app.cloud && <>
          {!!app.cloudIssue && <Text role="status" style={styles.detail}>{app.cloudIssue}</Text>}
          {!!app.endpoint && <>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: advanced }} aria-expanded={advanced}
              onPress={() => setAdvanced(!advanced)} style={styles.link}>
              <Text style={styles.linkText}>{advanced ? 'Hide connection settings' : 'Connection settings'}</Text>
            </Pressable>
            {advanced && <View style={styles.field}><Text style={styles.label}>Access token</Text>
              <TextInput style={s.input} accessibilityLabel="Cloud access token" secureTextEntry autoCapitalize="none" autoCorrect={false}
                value={app.token} onChangeText={app.setToken} editable={!locked} />
              <Text style={styles.detail}>Only needed if your server requires one. Cleared when the app closes.</Text>
            </View>}
          </>}
        </>}
      </View>
      {locked && <Text style={styles.detail}>Stop listening to change voice settings.</Text>}
    </Section>

    <Section title="Feedback">
      <View style={styles.card}>
        <Toggle title="Sounds" detail="Save confirmations and the rest timer chime." value={app.preferences.feedbackEnabled}
          onValueChange={app.toggleFeedback} accessibilityLabel="Sound feedback" />
      </View>
    </Section>

    <Section title="App">
      <View style={styles.card}>
        <View style={styles.field}><Text style={styles.label}>Your data</Text>
          <Text style={styles.detail}>Workouts are saved on this device. Removing app data deletes them.</Text>
        </View>
        <View style={styles.divider} />
        <Link href="/onboarding" asChild><Pressable style={styles.link}>
          <Text style={styles.linkText}>Review app setup</Text><Text style={styles.chevron} accessibilityElementsHidden>›</Text>
        </Pressable></Link>
      </View>
    </Section>
  </Screen>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={styles.section}><Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>{children}</View>;
}

function Toggle({ title, detail, accessibilityLabel, value, disabled, onValueChange }: {
  title: string; detail: string; accessibilityLabel: string; value: boolean; disabled?: boolean; onValueChange: (value: boolean) => void;
}) {
  return <View style={styles.toggle}>
    <View style={styles.toggleCopy}><Text style={styles.label}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>
    <Switch accessibilityLabel={accessibilityLabel} value={value} disabled={disabled} onValueChange={onValueChange}
      trackColor={{ false: '#3C3C43', true: colors.lime }} thumbColor={colors.text} />
  </View>;
}

function Choice({ label, accessibilityLabel = label, selected, onPress }: { label: string; accessibilityLabel?: string; selected: boolean; onPress: () => void }) {
  return <Pressable role="radio" aria-checked={selected} accessibilityLabel={accessibilityLabel} onPress={onPress}
    style={({ pressed }) => [styles.choice, selected && styles.selected, pressed && s.pressed]}>
    <Text style={[styles.choiceText, selected && styles.selectedText]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  sectionTitle: { color: colors.muted, fontSize: 14, lineHeight: 20, fontWeight: '600', paddingLeft: 4 },
  card: { ...surfaces.card, borderRadius: 24, padding: 18, gap: 18 },
  field: { gap: 8 },
  label: { color: colors.text, fontSize: 16, lineHeight: 23, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  toggle: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  toggleCopy: { flex: 1, gap: 5 },
  divider: { height: 1, backgroundColor: '#2A2A2E' },
  segments: { ...surfaces.inset, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 16, padding: 4, gap: 4 },
  choice: { flexGrow: 1, flexBasis: 56, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 10 },
  selected: { backgroundColor: '#E8E9ED', boxShadow: 'inset 0 1px 0 #FFFFFF, 0 3px 7px rgba(0,0,0,0.4)' },
  choiceText: { color: colors.muted, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  selectedText: { color: '#101012' },
  link: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  linkText: { color: colors.text, fontSize: 16, lineHeight: 23, flexShrink: 1 },
  chevron: { color: colors.muted, fontSize: 24 },
  error: { color: '#FFB8B0', fontSize: 14, lineHeight: 21 },
});
