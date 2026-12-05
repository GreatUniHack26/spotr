import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Wordmark } from '../ui/components';
import { VoiceOrb } from '../ui/VoiceOrb';
import { VoiceWave } from '../ui/VoiceWave';
import { Glass } from '../ui/Glass';
import { canOpenWorkout } from '../ui/preferences';
import { RestCountdown } from '../ui/RestCountdown';
import { CurrentExercise } from '../ui/WorkoutLog';
import { exerciseSetSummary, weightText } from '../workoutPresentation';
import { MotionPressable } from '../ui/motion';
import { ControlIcon } from '../ui/ControlIcon';

function preserveComposerFocus(event: { preventDefault(): void }) {
  // Keep the composer layout stable until the pointer activates its target.
  if (Platform.OS === 'web') event.preventDefault();
}

function Pressable(props: ComponentProps<typeof MotionPressable>) {
  return <MotionPressable {...props} onPointerDown={event => {
    preserveComposerFocus(event);
    props.onPointerDown?.(event);
  }} />;
}

export default function VoiceSession() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  return <VoiceControls app={app} preferences={app.preferences} />;
}

function VoiceControls({ app, preferences }: {
  app: ReturnType<typeof useWorkout>;
  preferences: NonNullable<ReturnType<typeof useWorkout>['preferences']>;
}) {
  const { height, fontScale } = useWindowDimensions();
  const largeText = fontScale > 1.2;
  const [leaving, setLeaving] = useState(false);
  const [details, setDetails] = useState(false);
  const [typing, setTyping] = useState(false);
  const composer = useRef<ComponentRef<typeof TextInput>>(null);
  const stop = useRef(app.endVoice);
  useEffect(() => { stop.current = app.endVoice; }, [app.endVoice]);
  useFocusEffect(useCallback(() => () => { void stop.current(); }, []));
  const recording = app.phase === 'recording';
  const starting = app.phase === 'starting';
  const processing = app.phase === 'busy';
  const block = app.state?.activeBlock;
  const summary = app.state && block ? exerciseSetSummary(app.state, block.exercise_id, preferences.weightUnit) : null;
  const metrics = summary?.latest;
  function toggleVoice() {
    composer.current?.blur();
    setTyping(false);
    void (recording ? app.stopVoice() : app.startVoice());
  }
  async function leave() {
    setLeaving(true);
    await app.endVoice();
    // Return to the caller without discarding an unfinished manual set draft.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }
  const status = recording ? app.cloudWakeListening ? 'Cloud listening · mic streaming' : app.conversationActive ? 'Conversation active' : 'Listening'
    : starting ? app.cloudWakeListening ? 'Connecting to cloud voice' : 'Connecting' : processing ? 'Processing' : 'Microphone off';
  return <SafeAreaView style={s.page}>
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      <View style={[styles.header, largeText && styles.headerLarge]}>
        <Wordmark />
        <View accessibilityLiveRegion="polite" style={[styles.sessionLabel, largeText && { width: '100%' }]}><View style={[styles.dot, recording && { backgroundColor: colors.lime }]} /><Text style={[s.caption, { flexShrink: 1 }]}>{status}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Voice settings" onPress={() => router.push('/settings')} style={[styles.circle, largeText && styles.settingsLarge]}><ControlIcon name="settings" /></Pressable>
      </View>
      <View style={styles.center}>
        {!typing && <>
        <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Pause voice agent' : 'Start voice agent'} disabled={leaving || app.voiceDisabled} onPress={toggleVoice} style={{ width: '100%', minWidth: 48, minHeight: 48 }}><VoiceOrb compact={height < 740} active={recording} busy={starting || processing} readLevel={app.readMicLevel} /></Pressable>
        {!!block && <Pressable accessibilityRole="button" accessibilityLabel="Show current exercise sets" onPress={() => setDetails(!details)} style={styles.exercise}>
          <Text style={styles.exerciseName}>{block.exercise_name}</Text>
          <Text style={[s.caption, s.numbers]}>{metrics ? `${metrics.weight ? `${weightText(metrics.weight.value)} ${metrics.weight.unit} · ` : ''}${metrics.reps} reps` : summary?.planned ? `${summary.planned} planned` : '0 sets'}  {details ? '⌃' : '⌄'}</Text>
        </Pressable>}
        </>}
      </View>
      <View style={styles.bottom}>
        <RestCountdown />
        {details && <Glass style={{ padding: 16, maxHeight: 180 }}><View style={s.spread}><Text style={s.caption}>Exercise</Text><Pressable accessibilityRole="button" accessibilityLabel="Hide exercise details" onPress={() => setDetails(false)} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 }}><Text style={s.body}>Close</Text></Pressable></View><ScrollView nestedScrollEnabled><CurrentExercise compact /></ScrollView></Glass>}
        {!!app.pending ? <Glass style={styles.confirm}>
          <Text style={s.body}>{app.pending}</Text>
          <Text style={s.caption}>{recording && app.handsFree
            ? app.conversationActive ? 'Say “confirm” or “discard”, or type yes or no.'
              : `Say “${app.wakePhrase} confirm” or “${app.wakePhrase} discard”, or type yes or no.`
            : 'Type yes or no, or use the buttons.'}</Text>
          <View style={styles.actions} onPointerDown={preserveComposerFocus}><View style={{ flex: 1 }}><Button label="Confirm" disabled={processing} onPress={() => { void app.accept(); }} /></View><View style={{ flex: 1 }}><Button label="Discard" secondary disabled={processing} onPress={app.cancel} /></View></View>
        </Glass> : <View style={styles.response}>
          {!!app.transcript && <Text style={styles.transcript}>{app.transcript}</Text>}
          <ScrollView key={app.status} style={styles.reply} nestedScrollEnabled>
            <Text accessibilityRole="text" accessibilityLabel={`Voice status: ${app.status.replace(/[.!?]+$/, '')}`} accessibilityLiveRegion="polite" style={[s.caption, { textAlign: 'center' }]}><Text key={app.events.at(-1)?.id}>{app.status}</Text></Text>
          </ScrollView>
          {app.state?.nextExercise && <Text accessibilityLiveRegion="polite" style={[s.body, s.accent, { textAlign: 'center' }]}>Next: {app.state.nextExercise.exercise_name}</Text>}
        </View>}
        <View style={styles.actions}>
          <Glass radius={999} style={[styles.inputPill, typing && styles.inputFocused]}>
            <TextInput ref={composer} accessibilityLabel="Message spotr" placeholder="Message" placeholderTextColor={colors.quiet} value={app.input} onChangeText={app.setInput}
              onFocus={() => { setTyping(true); setDetails(false); if (recording && !app.pending) void app.switchToChat(); }} onBlur={() => setTyping(false)} editable={!starting && !processing}
              onSubmitEditing={() => { void app.submit(); }} returnKeyType="send" allowFontScaling
              style={[styles.input, { height: Math.max(54, Math.ceil(20 * fontScale) + 24) }]} />
            {!!app.input.trim() && <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={app.pending ? starting || processing : app.disabled} onPress={() => { void app.submit(); }} style={styles.send}><ControlIcon name="send" color={colors.ink} /></Pressable>}
          </Glass>
          <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Mute microphone' : 'Start listening'} accessibilityState={{ selected: recording, disabled: leaving || app.voiceDisabled }} disabled={leaving || app.voiceDisabled}
            onPress={toggleVoice} style={[styles.circle, styles.mic, recording && styles.activeMic]}>
            {recording ? <ControlIcon name="pause" color={colors.ink} /> : <VoiceWave size={22} busy={starting || processing} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="End voice session" disabled={leaving} onPress={() => { void leave(); }} style={[styles.circle, styles.end]}><ControlIcon name="close" /></Pressable>
        </View>
        <View style={[s.spread, { flexWrap: 'wrap' }]}>
          <Text style={[s.caption, { maxWidth: '100%' }]}>{app.cloud ? 'Cloud fallback enabled' : 'On-device voice'}</Text>
          <Pressable accessibilityRole="button" onPress={app.toggleFeedback} style={styles.sound}><Text style={s.caption}>Sound {preferences.feedbackEnabled ? 'on' : 'off'}</Text></Pressable>
        </View>
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, gap: 8 },
  headerLarge: { flexDirection: 'column', alignItems: 'flex-start', gap: 12 },
  settingsLarge: { position: 'absolute', top: 12, right: 0 },
  sessionLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.quiet },
  center: { flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  exercise: { minWidth: 48, minHeight: 48, alignItems: 'center', gap: 4, maxWidth: '100%', padding: 12 },
  exerciseName: { color: colors.text, fontSize: 15, fontWeight: '500' },
  bottom: { paddingBottom: 8, gap: 12 },
  response: { gap: 6, paddingHorizontal: 4 },
  reply: { flexGrow: 0, maxHeight: 128 },
  transcript: { color: colors.text, fontSize: 17, lineHeight: 23, textAlign: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirm: { padding: 16, gap: 12 },
  inputPill: { flex: 1, minWidth: 0, minHeight: 56, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent' },
  inputFocused: { borderColor: colors.lime },
  input: { flex: 1, flexBasis: 0, minWidth: 0, color: colors.text, fontSize: 15, minHeight: 54, paddingHorizontal: 0, paddingVertical: 12, outlineWidth: 0 },
  circle: { width: 48, height: 48, flexShrink: 0, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: '#151517', borderWidth: 1, borderColor: '#353538' },
  mic: { width: 54, height: 54, backgroundColor: '#F5F5F7', borderColor: '#B6B8BC' },
  activeMic: { backgroundColor: colors.lime, borderColor: colors.lime },
  end: { width: 54, height: 54, backgroundColor: '#252528' },
  icon: { fontSize: 22, color: colors.text },
  send: { width: 48, height: 48, flexShrink: 0, marginRight: 8, backgroundColor: colors.lime, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  sound: { paddingVertical: 8, paddingLeft: 16, minWidth: 48, minHeight: 48, justifyContent: 'center' },
});
