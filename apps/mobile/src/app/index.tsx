import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
    <Button secondary label="Routines" onPress={() => router.push('/routines')} />
    {!state ? <View style={styles.empty}>
      <Text style={s.muted}>No exercises yet.</Text>
    </View> : <View style={s.gap}>
      {state.blocks.length === 0 && <Text style={s.muted}>No exercises yet.</Text>}
      <CurrentExercise />
      {state.blocks.filter(block => block.id !== state.activeBlock?.id).map(block => <View key={block.id} style={[s.gap, { paddingVertical: 12, borderTopWidth: 1, borderColor: colors.line }]}>
        <Text style={s.caption}>Earlier in this workout</Text><Text style={s.heading}>{block.exercise_name}</Text>
        <SetTable state={state} blockId={block.id} />
      </View>)}
    </View>}
    <ExercisePicker />
    {!!app.pending && <Button label="Review pending entry in Voice" onPress={() => router.push('/voice')} />}
    <Text style={s.caption} accessibilityLiveRegion="polite">{app.status}</Text>
  </Screen>;
}

const styles = StyleSheet.create({
  empty: { paddingVertical: 24 },
  voice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: '#353538', backgroundColor: '#111113' },
});
