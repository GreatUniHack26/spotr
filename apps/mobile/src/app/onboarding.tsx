import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Waveform, Wordmark } from '../ui/components';

export default function Onboarding() {
  const { step: parameter } = useLocalSearchParams<{ step?: string }>();
  const step = parameter === '2' ? 2 : parameter === '3' ? 3 : 1;
  const { preferences, updatePreferences, preferenceError, onboardingSound: sound, setOnboardingSound: setSound } = useWorkout();
  const [saving, setSaving] = useState(false);
  function leaveTour() {
    setSound(preferences?.feedbackEnabled ?? true);
    router.replace('/settings');
  }
  async function finish() {
    setSaving(true);
    if (await updatePreferences({ onboarded: true, feedbackEnabled: sound })) router.replace('/');
    setSaving(false);
  }
  return <Screen>
    <View style={s.header}>
      <Wordmark />
      {step > 1 || preferences?.onboarded ? <Pressable style={s.back} accessibilityRole="button" accessibilityLabel="Back"
        onPress={() => step > 1 ? router.replace({ pathname: '/onboarding', params: { step: String(step - 1) } }) : leaveTour()}>
        <Text style={s.muted}>‹  Back</Text>
      </Pressable> : <Text style={s.caption}>Made for the set.</Text>}
    </View>
    <View style={styles.progress} accessibilityLabel={`Onboarding step ${step} of 3`}>
      {[1, 2, 3].map(n => <View key={n} style={[styles.progressSegment, { backgroundColor: n <= step ? colors.lime : '#252528' }]} />)}
    </View>
    {step === 1 ? <>
      <Image source={require('../../assets/brand-bubble.png')} resizeMode="contain" style={styles.art} accessible={false} />
      <View style={s.gap}>
        <Text style={s.display} accessibilityRole="header">Less tapping.{"\n"}<Text style={s.accent}>More lifting.</Text></Text>
        <Text style={s.muted}>Your workout has your attention.{"\n"}Let your voice do the logging.</Text>
      </View>
    </> : step === 2 ? <>
      <View style={[s.gap, styles.intro]}>
        <Text style={s.display} accessibilityRole="header">Say the set.{"\n"}<Text style={s.accent}>It’s logged.</Text></Text>
        <Text style={s.muted}>Speak naturally. Call out the exercise, weight and reps. You can type, too.</Text>
      </View>
      <View style={s.card}>
        <View style={s.spread}><Text style={s.heading}>Bench press</Text><Text style={s.caption}>Example</Text></View>
        <Waveform active />
        <Text style={[s.body, { textAlign: 'center' }]}>“Sixty kilos for eight.”</Text>
        <View style={styles.sampleSet}><Text style={s.muted}>Set 1</Text><Text style={[s.heading, s.accent, s.numbers]}>60 kg × 8  ✓</Text></View>
      </View>
      <View style={s.gap}>
        <View style={s.spread}><Text style={s.muted}>Repeat a set</Text><Text style={s.body}>“Same again.”</Text></View>
        <View style={s.divider} />
        <View style={s.spread}><Text style={s.muted}>Make a correction</Text><Text style={s.body}>“That was 7 reps.”</Text></View>
        <Text style={s.caption}>If the numbers look uncertain, spotr asks you to check before saving.</Text>
      </View>
    </> : <>
      <View style={[s.gap, styles.intro]}>
        <Text style={s.display} accessibilityRole="header">Your mic.{"\n"}<Text style={s.accent}>Your call.</Text></Text>
        <Text style={s.muted}>No account needed. Your workout is saved on this device.</Text>
      </View>
      <View style={s.gap}>
        <Text style={s.heading}>You choose when to listen.</Text>
        <Text style={s.muted}>Microphone access is requested when you first tap Listen. You can stop at any time, or log by typing without mic access.</Text>
        <View style={s.divider} />
        <Text style={s.heading}>Cloud voice is optional.</Text>
        <Text style={s.muted}>ElevenLabs voice starts off. If you enable it in Settings, audio is sent to ElevenLabs while listening. Hands-free mode also streams audio before your wake phrase.</Text>
        <View style={s.divider} />
        <View style={s.spread}><View style={{ flex: 1, gap: 4 }}><Text style={s.heading}>Sound feedback</Text><Text style={s.muted}>Hear confirmations and questions.</Text></View>
          <Switch accessibilityLabel="Sound feedback" value={sound} onValueChange={setSound} trackColor={{ false: '#353538', true: colors.lime }} thumbColor="#F5F5F7" />
        </View>
      </View>
    </>}
    <View style={styles.bottom}>
      {!!preferenceError && <Text accessibilityLiveRegion="polite" style={s.muted}>{preferenceError}</Text>}
      <Button label={step === 1 ? 'Get started  →' : step === 2 ? 'Continue  →' : saving ? 'Saving…' : 'Start my workout  →'}
        disabled={saving || (step === 3 && !preferences)}
        onPress={() => step < 3 ? router.replace({ pathname: '/onboarding', params: { step: String(step + 1) } }) : void finish()} />
      <Text style={[s.caption, { textAlign: 'center' }]}>{step === 3 ? 'No mic access needed to get started.' : 'Built around your workout. Not your screen.'}</Text>
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6 },
  progressSegment: { height: 3, flex: 1, borderRadius: 3 },
  art: { width: '100%', height: 260, alignSelf: 'center', marginVertical: -12 },
  intro: { paddingTop: 24, paddingBottom: 8 },
  sampleSet: { backgroundColor: '#19191C', borderRadius: 14, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  bottom: { marginTop: 'auto', paddingTop: 12, gap: 12 },
});
