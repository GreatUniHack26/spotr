import { Link, Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Tabs, Wordmark } from '../ui/components';
import { VoiceOrb } from '../ui/VoiceOrb';
import { CurrentExercise, ExercisePicker, SetTable } from '../ui/WorkoutLog';
import { Glass } from '../ui/Glass';

export default function WorkoutScreen() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Wordmark /><Text style={s.muted}>Getting your workout ready…</Text></Screen>;
  if (!app.preferences.onboarded) return <Redirect href="/onboarding" />;
  const { state, phase } = app;
  const recording = phase === 'recording';
  const sets = state?.sets.length ?? 0;
  return <Screen footer={<Tabs active="workout" />}>
    <View style={s.header}><Wordmark /><Text style={s.badge}>Saved on this device</Text></View>
    <View style={[s.gap, { paddingTop: 12 }]}>
      <Text style={s.caption}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      <Text style={s.title} accessibilityRole="header">{state ? 'Your workout.' : 'Your next set.'}{"\n"}<Text style={s.accent}>{state ? 'One set at a time.' : 'Not in your notes.'}</Text></Text>
    </View>
    {!state ? <View style={styles.empty}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open voice session" onPress={() => router.push('/voice')} style={{ width: '100%' }}><VoiceOrb /></Pressable>
      <Text style={s.heading}>A fresh start.</Text>
      <Text style={[s.muted, { textAlign: 'center' }]}>Say or type “start bench press”.{"\n"}Then call out your first set.</Text>
    </View> : <View style={s.gap}>
      <View style={s.spread}><Text style={s.heading}>Your workout</Text><Text style={[s.caption, s.numbers]}>{sets} {sets === 1 ? 'set' : 'sets'} · {state.blocks.length} {state.blocks.length === 1 ? 'exercise' : 'exercises'}</Text></View>
      {state.blocks.length === 0 && <Text style={s.muted}>Workout started. Say an exercise to begin logging.</Text>}
      <CurrentExercise />
      {state.blocks.filter(block => block.id !== state.activeBlock?.id).map(block => <View key={block.id} style={[s.gap, { paddingVertical: 12, borderTopWidth: 1, borderColor: colors.line }]}>
        <Text style={s.caption}>Earlier in this workout</Text><Text style={s.heading}>{block.exercise_name}</Text>
        <SetTable state={state} blockId={block.id} />
      </View>)}
    </View>}
    <ExercisePicker />
    {!!app.pending && <View style={styles.confirm} accessibilityLiveRegion="polite">
      <Text style={[s.heading, s.accent]}>Does that look right?</Text><Text style={s.body}>{app.pending}</Text>
      <Button label="Confirm command" onPress={() => { void app.accept(); }} disabled={phase === 'busy'} />
      <Button label="Discard" secondary onPress={app.cancel} disabled={phase === 'busy'} />
    </View>}
    <Glass style={{ padding: 20, gap: 14 }}>
      <View style={s.spread}><Text style={s.heading}>{recording ? 'Listening.' : phase === 'busy' ? 'One moment.' : 'Say it. Log it.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={app.preferences.feedbackEnabled ? 'Mute sound feedback' : 'Enable sound feedback'}
          onPress={app.toggleFeedback} style={styles.soundButton}><Text style={s.caption}>Sound {app.preferences.feedbackEnabled ? 'on' : 'off'}</Text></Pressable>
      </View>
      <Text style={s.muted} accessibilityLiveRegion="polite">{app.status}</Text>
      {!!app.transcript && <Text style={s.body}>“{app.transcript}”</Text>}
      {!!app.parsed && <Text style={s.caption}>{app.parsed}</Text>}
      <Button label={recording ? 'Return to voice session  ●' : 'Open voice session  ●'} onPress={() => router.push('/voice')} />
      <Text style={[s.caption, { textAlign: 'center' }]}>{recording ? app.handsFree ? `Say “${app.wakePhrase}” before each command.` : 'A pause ends your command. Tap to stop sooner.' : 'Mic access only when you choose to listen.'}</Text>
    </Glass>
    <View style={s.gap}>
      <Text style={s.heading}>Or type it.</Text>
      <TextInput style={s.input} placeholder={state?.activeBlock ? '60 kg for 8' : 'Start bench press'} placeholderTextColor={colors.quiet}
        accessibilityLabel="Workout command" value={app.input} onChangeText={app.setInput} editable={!app.disabled}
        onSubmitEditing={() => { void app.submit(); }} returnKeyType="send" autoCorrect={false} />
      <Button label="Log command  →" secondary disabled={app.disabled || !app.input.trim()} onPress={() => { void app.submit(); }} />
      <Text style={s.caption}>“Same again” repeats your last set. “That was 7 reps” corrects it. “Undo” takes it back.</Text>
    </View>
    <Link href="/settings" style={StyleSheet.flatten([s.muted, { minHeight: 44, paddingVertical: 12, textAlign: 'center' }])}>Voice & privacy settings  ↗</Link>
  </Screen>;
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: 8, paddingBottom: 4 },
  confirm: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#7BA326', backgroundColor: '#131B05', borderRadius: 24, padding: 20, gap: 14 },
  soundButton: { minWidth: 70, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
});
