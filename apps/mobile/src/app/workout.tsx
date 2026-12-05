import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Back, Button, colors, Screen, s, Tabs, Wordmark } from '../ui/components';
import { ExerciseLabel } from '../ui/ExerciseLabel';
import { canOpenWorkout } from '../ui/preferences';
import { RestCountdown } from '../ui/RestCountdown';
import { CurrentExercise, ExercisePicker, SetTable } from '../ui/WorkoutLog';
import { nextPlannedWeight, workoutExercises } from '../workoutPresentation';

export default function WorkoutScreen() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Wordmark /><Text style={s.muted}>Getting your workout ready…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  const { state, phase } = app;
  const unit = app.preferences.weightUnit;
  const recording = phase === 'recording';
  const sets = state?.sets.filter(({ record }) => record.status === 'completed').length ?? 0;
  return <Screen footer={<Tabs active="workout" />}>
    <View style={s.header}><Wordmark /><Pressable accessibilityRole="button" onPress={() => router.push('/voice')} style={styles.voice}><Text style={[s.body, s.accent]}>{recording ? '● Voice active' : '◉ Voice'}</Text></Pressable></View>
    <View style={s.spread}>
      <Text style={[s.title, { flex: 1 }]} accessibilityRole="header">{state?.routineId ? state.workout.name : 'Workout'}</Text>
      <Text style={[s.caption, s.numbers]}>{sets} saved {sets === 1 ? 'set' : 'sets'}</Text>
    </View>
    <RestCountdown />
    {state?.nextExercise && <Text style={[s.body, s.accent]} accessibilityLiveRegion="polite">Next: {state.nextExercise.exercise_name}</Text>}
    <Back label="Routines" />
    {!state ? <View style={styles.empty}>
      {app.plans.length ? app.plans.map(plan => <View key={plan.id} style={s.gap}>
        <Text style={s.heading}>{plan.name}</Text>
        <Text style={s.caption}>Up next: {plan.days[plan.nextDay].dayName}</Text>
        <Button label={`Start ${plan.days[plan.nextDay].dayName}`} disabled={app.disabled} onPress={() => { void app.startPlan(plan.id); }} />
      </View>) : <>
        <Text style={s.muted}>No exercises yet.</Text>
        <Button label="Create a plan in chat" onPress={() => router.push('/voice')} />
      </>}
    </View> : <View style={s.gap}>
      {state.blocks.length === 0 && <Text style={s.muted}>No exercises yet.</Text>}
      <CurrentExercise />
      {workoutExercises(state).filter(exercise => exercise.exerciseId !== state.activeBlock?.exercise_id).map(exercise => <View key={exercise.exerciseId} style={[s.gap, { paddingVertical: 12, borderTopWidth: 1, borderColor: colors.line }]}>
        <ExerciseLabel id={exercise.exerciseId} name={exercise.name} labelStyle={s.heading} editable
          weight={nextPlannedWeight(state, new Set(state.blocks.filter(block => block.exercise_id === exercise.exerciseId).map(block => block.id)))} />
        <SetTable state={state} exerciseId={exercise.exerciseId} unit={unit} />
      </View>)}
    </View>}
    <ExercisePicker />
    {!!state && <Button label="Finish workout" secondary disabled={app.disabled} onPress={() => { void app.finishWorkout(state.streamId); }} />}
    {!!app.pending && <Button label="Review pending entry in Voice" onPress={() => router.push('/voice')} />}
    <Text style={s.caption} accessibilityLiveRegion="polite">{app.status}</Text>
  </Screen>;
}

const styles = StyleSheet.create({
  empty: { paddingVertical: 24 },
  voice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: '#353538', backgroundColor: '#111113' },
});
