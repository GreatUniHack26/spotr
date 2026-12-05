import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Wordmark } from '../ui/components';
import { VoiceOrb } from '../ui/VoiceOrb';
import { Glass } from '../ui/Glass';
import { CurrentExercise } from '../ui/WorkoutLog';

export default function VoiceSession() {
  const app = useWorkout();
  const [leaving, setLeaving] = useState(false);
  const stop = useRef(app.endVoice);
  useEffect(() => { stop.current = app.endVoice; }, [app.endVoice]);
  useEffect(() => () => { void stop.current(); }, []);
  if (!app.preferences) return <Screen><Text style={s.muted}>Getting ready…</Text></Screen>;
  if (!app.preferences.onboarded) return <Redirect href="/onboarding" />;
  const recording = app.phase === 'recording';
  const starting = app.phase === 'starting';
  const processing = app.phase === 'busy';
  async function leave() {
    setLeaving(true);
    await app.endVoice();
    router.dismissTo('/');
  }
  return <Screen>
    <View style={s.header}><Wordmark /><Pressable accessibilityRole="button" accessibilityLabel="Close voice session" disabled={leaving}
      onPress={() => { void leave(); }} style={styles.close}><Text style={s.body}>✕</Text></Pressable></View>
    <View style={styles.sessionLabel}><View style={[styles.dot, { backgroundColor: recording ? colors.lime : colors.quiet }]} />
      <Text style={s.caption}>{recording ? 'Microphone on' : starting ? 'Connecting' : processing ? 'Processing' : 'Voice session'}</Text></View>
    <View style={styles.center}>
      <VoiceOrb active={recording} busy={starting || processing} readLevel={app.readMicLevel} />
      <View style={styles.copy}><Text accessibilityRole="header" style={[s.title, styles.centerText]}>
        {app.pending ? 'A quick check.' : recording ? 'I’m listening.' : starting ? 'Getting ready.' : processing ? 'Got it.' : 'Your set. Say it.'}</Text>
        <Text style={[s.muted, styles.centerText]}>{recording ? app.handsFree ? `Say “${app.wakePhrase}”, then your set.` : 'Speak naturally. A pause ends your command.' : 'Less screen time. More time under the bar.'}</Text></View>
    </View>
    {!!app.state?.activeBlock && <Glass style={{ padding: 18 }}><CurrentExercise compact /></Glass>}
    <View style={styles.response} accessibilityLiveRegion="polite">
      {!!app.transcript && <Text style={[s.body, styles.centerText]}>“{app.transcript}”</Text>}
      <Text style={[s.muted, styles.centerText]}>{app.status}</Text>
      {!!app.parsed && <Text style={[s.caption, styles.centerText]}>{app.parsed}</Text>}
    </View>
    {!!app.pending && <View style={[s.card, { borderColor: '#58791B' }]}>
      <Text style={s.body}>{app.pending}</Text>
      <Button label="Confirm command" disabled={processing} onPress={() => { void app.accept(); }} />
      <Button label="Discard" secondary disabled={processing} onPress={app.cancel} />
    </View>}
    <View style={styles.controls}>
      <Button label={recording ? 'Stop listening  ■' : starting ? 'Starting microphone…' : processing ? 'Processing…' : 'Start listening  ●'}
        disabled={leaving || app.voiceDisabled} onPress={() => { void (recording ? app.stopVoice() : app.startVoice()); }} />
      <View style={s.spread}>
        <Pressable accessibilityRole="button" onPress={app.toggleFeedback} style={styles.quietButton}><Text style={s.muted}>Sound {app.preferences.feedbackEnabled ? 'on' : 'off'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={leaving} onPress={() => { void leave(); }} style={styles.quietButton}><Text style={s.body}>{leaving ? 'Closing…' : 'Type instead  ↗'}</Text></Pressable>
      </View>
      <Text style={[s.caption, styles.centerText]}>{app.cloud ? 'ElevenLabs is on. Audio is sent while listening.' : 'Cloud voice is off. Mic access starts when you tap Listen.'}</Text>
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#171719', borderWidth: 1, borderColor: '#303033' },
  sessionLabel: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  center: { flexGrow: 1, justifyContent: 'center', paddingBottom: 8 },
  copy: { gap: 12, alignItems: 'center' },
  centerText: { textAlign: 'center' },
  response: { gap: 8, minHeight: 58, justifyContent: 'center' },
  controls: { gap: 12, marginTop: 'auto' },
  quietButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
});
