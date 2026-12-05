import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Waveform, Wordmark } from '../ui/components';
import { Glass } from '../ui/Glass';
import { readVoicePermission, type PermissionKind, type VoicePermission } from '../voice/permissions';

const initialPermission: VoicePermission = { status: 'undetermined', canAskAgain: true };
const permissionLabel = (value: VoicePermission) => ({ undetermined: 'Not enabled', granted: 'Allowed', denied: 'Blocked', unavailable: 'Unavailable' })[value.status];

export default function Onboarding() {
  const { step: parameter } = useLocalSearchParams<{ step?: string }>();
  const number = Number(parameter);
  const step = Number.isInteger(number) && number >= 1 && number <= 6 ? number : 1;
  const app = useWorkout();
  const { preferences, updatePreferences, preferenceError, onboardingSound: sound, setOnboardingSound: setSound } = app;
  const [saving, setSaving] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [checkedStep, setCheckedStep] = useState<number | null>(null);
  const checking = step >= 4 && checkedStep !== step;
  const [mic, setMic] = useState<VoicePermission>(initialPermission);
  const [speech, setSpeech] = useState<VoicePermission>(initialPermission);
  const [example, setExample] = useState(false);
  const [notice, setNotice] = useState('');
  const [entry] = useState(() => new Animated.Value(1));
  const kind: PermissionKind | null = step === 4 ? 'microphone' : step === 5 ? 'speech' : null;
  const permission = kind === 'microphone' ? mic : speech;
  const unit = preferences?.weightUnit ?? 'kg';

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (reduce || !mounted) return;
      entry.setValue(0);
      Animated.timing(entry, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    });
    return () => { mounted = false; entry.stopAnimation(); };
  }, [entry, step, example]);

  useEffect(() => {
    if (step < 4) return;
    let mounted = true;
    void Promise.all([readVoicePermission('microphone'), readVoicePermission('speech')]).then(([a, b]) => {
      if (mounted) { setMic(a); setSpeech(b); setCheckedStep(step); }
    });
    return () => { mounted = false; };
  }, [step]);

  function next() { setNotice(''); router.replace({ pathname: '/onboarding', params: { step: String(step + 1) } }); }
  async function checkAgain() {
    if (!kind) return;
    setRequesting(true);
    const result = await readVoicePermission(kind);
    (kind === 'microphone' ? setMic : setSpeech)(result);
    setRequesting(false);
  }
  async function allow() {
    if (!kind) return;
    if (permission.status === 'granted' || permission.status === 'unavailable') return next();
    if (permission.status === 'denied' && !permission.canAskAgain) {
      if (Platform.OS !== 'web') {
        await Linking.openSettings().catch(() => setNotice('Open device Settings to change this permission.'));
      } else await checkAgain();
      return;
    }
    setRequesting(true);
    const result = await readVoicePermission(kind, true);
    (kind === 'microphone' ? setMic : setSpeech)(result);
    setRequesting(false);
  }
  async function finish(voice = false) {
    setSaving(true);
    if (await updatePreferences({ onboarded: true, feedbackEnabled: sound })) router.replace(voice ? '/voice' : '/');
    setSaving(false);
  }
  const blocked = permission.status === 'denied';
  const permissionButton = requesting ? 'Waiting for permission…' : checking ? 'Checking…'
    : permission.status === 'granted' || permission.status === 'unavailable' ? 'Continue'
    : blocked && !permission.canAskAgain ? Platform.OS === 'web' ? 'Check again' : 'Open Settings'
    : kind === 'microphone' ? 'Allow microphone' : 'Allow speech recognition';
  const voiceReady = mic.status === 'granted' && speech.status === 'granted';
  const footer = <View style={styles.footer}>
    {!!(preferenceError || notice) && <Text style={s.muted} accessibilityLiveRegion="polite">{preferenceError || notice}</Text>}
    <Button label={kind ? permissionButton : step === 1 ? 'Get started' : step === 6 ? saving ? 'Saving…' : 'Open workout' : 'Continue'}
      disabled={saving || requesting || checking || !preferences}
      onPress={() => { if (kind) void allow(); else if (step === 6) void finish(); else next(); }} />
    {!!kind && !['granted', 'unavailable'].includes(permission.status) && <Pressable accessibilityRole="button" onPress={next} disabled={requesting} style={styles.skip}><Text style={s.muted}>Continue without {kind === 'microphone' ? 'microphone' : 'speech'}</Text></Pressable>}
    {!!kind && blocked && Platform.OS !== 'web' && <Pressable accessibilityRole="button" disabled={requesting} onPress={() => { void checkAgain(); }} style={styles.skip}><Text style={s.body}>Check again</Text></Pressable>}
    {step === 6 && voiceReady && <Button label="Try voice" secondary disabled={saving} onPress={() => { void finish(true); }} />}
  </View>;

  return <Screen footer={footer}>
    <View style={s.header}><Wordmark />{(step > 1 || preferences?.onboarded) && <Pressable accessibilityRole="button" accessibilityLabel="Back" disabled={requesting || saving} style={s.back} onPress={() => {
      setNotice('');
      if (step > 1) router.replace({ pathname: '/onboarding', params: { step: String(step - 1) } });
      else { setSound(preferences?.feedbackEnabled ?? true); router.replace('/settings'); }
    }}><Text style={s.body}>‹ Back</Text></Pressable>}</View>
    <View style={styles.progress} accessibilityLabel={`Onboarding step ${step} of 6`}>{[1, 2, 3, 4, 5, 6].map(n => <View key={n} style={[styles.segment, n <= step && { backgroundColor: colors.lime }]} />)}</View>
    <Animated.View style={{ gap: 24, opacity: entry, transform: [{ translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
      {step === 1 ? <>
        <Image source={require('../../assets/brand-bubble.png')} resizeMode="contain" style={styles.art} accessible={false} />
        <Text style={s.display} accessibilityRole="header">Set up spotr</Text>
        <Text style={s.muted}>Log exercises, weight and reps by voice or by hand.</Text>
      </> : step === 2 ? <>
        <Text style={s.title} accessibilityRole="header">Preview logging</Text>
        <Glass style={styles.preview}>
          <View style={s.spread}><Text style={s.caption}>Voice</Text><Text style={s.badge}>Example</Text></View>
          <Waveform active />
          <Text style={s.body}>{example ? '“Switch to squats. 80 kilos for 5.”' : '“Bench press. 60 kilos for 8.”'}</Text>
          <View style={s.divider} />
          <Text style={[s.heading, s.accent]}>{example ? 'Barbell Squat' : 'Barbell Bench Press'}</Text>
          <View style={s.spread}><Text style={s.caption}>Set</Text><Text style={s.caption}>Weight</Text><Text style={s.caption}>Reps</Text><Text style={s.caption}>Saved</Text></View>
          <View style={styles.exampleRow}><Text style={s.body}>1</Text><Text style={[s.body, s.numbers]}>{example ? 80 : 60} kg</Text><Text style={[s.body, s.numbers]}>{example ? 5 : 8}</Text><Text style={s.accent}>✓</Text></View>
        </Glass>
        <Button label="Switch exercise in preview" secondary onPress={() => setExample(!example)} />
      </> : step === 3 ? <>
        <Text style={s.title} accessibilityRole="header">Weight units</Text>
        {(['kg', 'lb'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: unit === value }} accessibilityLabel={value === 'kg' ? 'Kilograms' : 'Pounds'} onPress={() => { void updatePreferences({ weightUnit: value }); }} style={[styles.choice, unit === value && styles.selected]}>
          <View style={s.gap}><Text style={[styles.unit, unit === value && s.accent]}>{value}</Text><Text style={s.muted}>{value === 'kg' ? 'Kilograms' : 'Pounds'}</Text></View><Text style={[s.heading, unit === value && s.accent]}>{unit === value ? '●' : '○'}</Text>
        </Pressable>)}
      </> : kind ? <>
        <Text style={s.title} accessibilityRole="header">{kind === 'microphone' ? 'Microphone' : 'Speech recognition'}</Text>
        <Text style={s.muted}>{kind === 'microphone' ? 'Capture audio only while a voice session is running.' : 'Turn spoken exercise names, weight and reps into workout entries.'}</Text>
        <Glass style={styles.preview}>
          <View style={s.spread}><Text style={s.caption}>{kind === 'microphone' ? 'Voice controls preview' : 'Transcription preview'}</Text><Text style={s.caption}>Example</Text></View>
          {kind === 'microphone' ? <><Waveform /><View style={styles.controls}><View style={styles.previewPill}><Text style={s.caption}>Message spotr</Text></View><View style={styles.mic}><Text style={[s.heading, { color: colors.ink }]}>●</Text></View></View></> : <><Text style={s.body}>“60 kilos for 8”</Text><View style={s.divider} /><Text style={[s.heading, s.accent, s.numbers]}>60 kg × 8</Text></>}
        </Glass>
        <View style={styles.result} accessibilityLiveRegion="polite"><View style={[styles.statusDot, permission.status === 'granted' && { backgroundColor: colors.lime }]} /><Text style={s.body}>{permissionLabel(permission)}</Text></View>
        {blocked && <Text style={s.muted}>{Platform.OS === 'web' ? 'Allow microphone access in this browser’s site settings, then check again. Manual logging is available without it.' : 'Enable access for spotr in device Settings, then return and check again.'}</Text>}
        {permission.status === 'unavailable' && <Text style={s.muted}>{kind === 'speech' ? 'On-device recognition is unavailable here. You can use manual logging or enable optional cloud voice in Settings.' : 'A microphone is not available here. You can still log sets manually.'}</Text>}
      </> : <>
        <Text style={s.title} accessibilityRole="header">Setup</Text>
        <Glass style={styles.preview}>
          {[['Microphone', permissionLabel(mic)], ['Speech recognition', permissionLabel(speech)], ['Weight units', unit], ['Cloud voice', app.cloud ? 'On' : 'Off']].map(([label, value]) => <View key={label} style={s.spread}><Text style={s.body}>{label}</Text><Text style={value === 'Allowed' ? [s.body, s.accent] : s.muted}>{value}</Text></View>)}
        </Glass>
        <View style={s.spread}><View style={{ flex: 1, gap: 4 }}><Text style={s.heading}>Sound feedback</Text><Text style={s.muted}>Confirmations and saved-set tones.</Text></View><Switch accessibilityLabel="Sound feedback" value={sound} onValueChange={setSound} trackColor={{ false: '#353538', true: colors.lime }} thumbColor={colors.text} /></View>
        <Text style={s.caption}>Cloud audio requires a separate opt-in in Settings.</Text>
      </>}
    </Animated.View>
  </Screen>;
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6 },
  segment: { height: 3, flex: 1, borderRadius: 3, backgroundColor: '#252528' },
  art: { width: '100%', height: 240, alignSelf: 'center', marginVertical: -8 },
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16, gap: 8, backgroundColor: colors.ink },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  preview: { padding: 22, gap: 20 },
  exampleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, backgroundColor: '#182208', borderRadius: 10 },
  choice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 28, borderWidth: 1, borderColor: '#37373A', padding: 24, backgroundColor: '#0D0D0F' },
  selected: { borderColor: '#7EAD27', backgroundColor: '#121B06' },
  unit: { color: colors.text, fontSize: 42, lineHeight: 46, fontWeight: '600', letterSpacing: -1.8 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.quiet },
  controls: { flexDirection: 'row', gap: 10 },
  previewPill: { flex: 1, borderRadius: 999, padding: 16, borderWidth: 1, borderColor: '#353538' },
  mic: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
});
