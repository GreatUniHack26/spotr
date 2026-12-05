import { Link, Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Tabs, Wordmark } from '../ui/components';
import { CurrentExercise, ExercisePicker, SetTable } from '../ui/WorkoutLog';

export default function WorkoutScreen() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Wordmark /><Text style={s.muted}>Getting your workout ready…</Text></Screen>;
  if (!app.preferences.onboarded) return <Redirect href="/onboarding" />;
  const { state, phase } = app;
  const recording = phase === 'recording';
  const sets = state?.sets.length ?? 0;
  return <Screen footer={<Tabs active="workout" />}>
    <View style={s.header}><Wordmark /><Pressable accessibilityRole="button" onPress={() => router.push('/voice')} style={styles.voice}><Text style={[s.body, s.accent]}>{recording ? '● Voice active' : '◉ Voice'}</Text></Pressable></View>
    <View style={s.spread}>
      <Text style={s.title} accessibilityRole="header">Workout</Text>
      <Text style={[s.caption, s.numbers]}>{sets} saved {sets === 1 ? 'set' : 'sets'}</Text>
    </View>
    {!state ? <View style={styles.empty}>
      <Text style={s.muted}>No exercises yet.</Text>
    </View> : <View style={s.gap}>
      {state.blocks.length === 0 && <Text style={s.muted}>Workout started. Say an exercise to begin logging.</Text>}
      <CurrentExercise />
      {state.blocks.filter(block => block.id !== state.activeBlock?.id).map(block => <View key={block.id} style={[s.gap, { paddingVertical: 12, borderTopWidth: 1, borderColor: colors.line }]}>
        <Text style={s.caption}>Earlier in this workout</Text><Text style={s.heading}>{block.exercise_name}</Text>
        <SetTable state={state} blockId={block.id} />
      </View>)}
    </View>}
    <ExercisePicker />
    {!!app.pending && <View style={styles.confirm} accessibilityLiveRegion="polite">
      <Text style={[s.heading, s.accent]}>Confirm command</Text><Text style={s.body}>{app.pending}</Text>
      <Button label="Confirm command" onPress={() => { void app.accept(); }} disabled={phase === 'busy'} />
      <Button label="Discard" secondary onPress={app.cancel} disabled={phase === 'busy'} />
    </View>}
    <View style={s.gap}>
      <Text style={s.caption}>Command</Text>
      <TextInput style={s.input} placeholder={state?.activeBlock ? '60 kg for 8' : 'Start bench press'} placeholderTextColor={colors.quiet}
        accessibilityLabel="Workout command" value={app.input} onChangeText={app.setInput} editable={!app.disabled}
        onSubmitEditing={() => { void app.submit(); }} returnKeyType="send" autoCorrect={false} />
      <Button label="Send" secondary disabled={app.disabled || !app.input.trim()} onPress={() => { void app.submit(); }} />
      <Text style={s.caption} accessibilityLiveRegion="polite">{app.status}</Text>
    </View>
    <Link href="/settings" style={StyleSheet.flatten([s.muted, { minHeight: 44, paddingVertical: 12, textAlign: 'center' }])}>Voice & privacy settings  ↗</Link>
  </Screen>;
}

const styles = StyleSheet.create({
  empty: { paddingVertical: 24 },
  voice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: '#353538', backgroundColor: '#111113' },
  confirm: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#7BA326', backgroundColor: '#131B05', borderRadius: 24, padding: 20, gap: 14 },
  soundButton: { minWidth: 70, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
});
