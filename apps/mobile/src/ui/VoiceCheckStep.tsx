import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { localRecognizer } from '../voice/local';
import { VoiceCheckSession } from '../voice/check';
import { Button, colors, s } from './components';
import { feedback } from './haptics';
import { MotionEntry, MotionPressable as Pressable, type SlideDirection } from './motion';
import { OnboardingFrame, onboardingStyles as o } from './OnboardingFrame';
import { VoiceOrb } from './VoiceOrb';

const silence = () => 0;
export function VoiceCheckStep({ ready, checking, next, back, step = 6, total = 8, direction }: { ready: boolean; checking: boolean; next: () => void; back: () => void; step?: number; total?: number; direction?: SlideDirection }) {
  const app = useWorkout();
  const unit = app.preferences?.weightUnit ?? 'kg';
  const [session] = useState(() => new VoiceCheckSession(localRecognizer, unit, result => { app.setOnboardingVoiceCheck(result); if (result) feedback('success'); }, app.onboardingVoiceCheck));
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  useEffect(() => () => session.dispose(), [session]);
  const passed = state.phase === 'passed';
  const listening = state.phase === 'listening';
  const busy = state.phase === 'starting' || state.phase === 'checking';
  const example = unit === 'kg' ? 'Bench press. 60 kilos for 8.' : 'Bench press. 135 pounds for 8.';
  const footer = <View style={o.footer}>
    <Button label={checking ? 'Checking…' : passed || !ready ? 'Continue' : listening ? 'Done' : busy ? state.phase === 'starting' ? 'Starting…' : 'Checking voice…' : state.phase === 'failed' ? 'Try again' : 'Start voice check'}
      disabled={busy || checking} onPress={() => { if (passed || !ready) next(); else if (listening) void session.stop(); else void session.start(() => app.endVoice('mute')); }} />
    {!passed && ready && <Pressable accessibilityRole="button" onPress={next} style={o.skip}><Text style={s.muted}>Skip voice check</Text></Pressable>}
    {passed && <Pressable accessibilityRole="button" onPress={() => { void session.start(() => app.endVoice('mute')); }} style={o.skip}><Text style={s.muted}>Check again</Text></Pressable>}
  </View>;
  return <OnboardingFrame step={step} total={total} direction={direction} footer={footer} onBack={back}>
    <Text style={s.title} accessibilityRole="header">{passed ? 'Voice check passed' : 'Try your voice'}</Text>
    <Text style={s.muted}>{passed ? 'Your example wasn’t added to your workout.' : checking ? 'Checking microphone and speech access.' : ready ? 'Say the example, then tap Done.' : 'Voice isn’t available with the current permissions. You can continue with manual logging.'}</Text>
    {passed ? <MotionEntry style={styles.successStage}><View style={styles.success}><Text style={styles.check}>✓</Text></View><Text style={[s.heading, s.accent]} accessibilityLiveRegion="polite">Heard correctly</Text></MotionEntry>
      : <VoiceOrb active={listening} busy={busy} readLevel={silence} compact />}
    <View style={s.card}>
      <Text style={s.caption}>{passed ? 'RECOGNIZED' : listening ? 'LISTENING' : 'SAY'}</Text>
      <Text style={s.heading}>{state.text || example}</Text>
      {passed && state.result && <><View style={s.divider} /><Text style={s.body}>{state.result.exercise}</Text><Text style={[s.title, s.numbers]}>{state.result.metrics.weight ? `${state.result.metrics.weight.value} ${state.result.metrics.weight.unit} × ` : ''}{state.result.metrics.reps}<Text style={s.muted}> reps</Text></Text></>}
    </View>
    <Text style={s.muted} accessibilityLiveRegion="polite">{state.error || (listening ? 'Listening' : busy ? 'Processing' : '')}</Text>
  </OnboardingFrame>;
}
const styles = StyleSheet.create({ successStage: { minHeight: 208, alignItems: 'center', justifyContent: 'center', gap: 20 }, success: { width: 100, height: 100, borderRadius: 50, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }, check: { fontSize: 52, color: '#000000' } });
