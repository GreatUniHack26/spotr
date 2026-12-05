import { workoutHistory } from '@spotr/domain';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Back, Screen, s } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';
import { metricsInUnit, weightText, workoutExercises } from '../workoutPresentation';

export default function WorkoutDetail() {
  const app = useWorkout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useMemo(() => workoutHistory(app.events).find(item => item.streamId === id), [app.events, id]);
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading workout…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  if (!app.historyReady) return <Screen><Back href="/profile" label="Profile" /><Text style={s.muted}>{app.historyError ? 'Could not load workout. Reopen the app to try again.' : 'Loading workout…'}</Text></Screen>;
  if (!state) return <Screen><Back href="/profile" label="Profile" /><Text style={s.heading}>Workout not found</Text><Text style={s.muted}>This workout is unavailable or has been archived.</Text></Screen>;
  const duration = state.workout.ended_at ? Math.max(0, Math.round((Date.parse(state.workout.ended_at) - Date.parse(state.workout.started_at)) / 60000)) : null;
  return <Screen>
    <Back href="/profile" label="Profile" />
    <Text style={s.title} accessibilityRole="header">{state.workout.name || 'Workout'}</Text>
    <Text style={s.muted}>{new Date(state.workout.started_at).toLocaleString()} · {state.workout.status}{duration !== null && Number.isFinite(duration) ? ` · ${duration} min` : ''}</Text>
    {!!state.workout.notes && <Text style={s.body}>{state.workout.notes}</Text>}
    {!state.blocks.length && <Text style={s.muted}>No exercises saved in this workout.</Text>}
    {workoutExercises(state).map(exercise => {
      const blocks = state.blocks.filter(block => block.exercise_id === exercise.exerciseId);
      const sets = state.sets.filter(set => blocks.some(block => block.id === set.record.block_id) && set.record.status === 'completed');
      return <View key={exercise.exerciseId} style={s.card}>
        <Text style={s.heading}>{exercise.name}</Text>
        {!sets.length && <Text style={s.muted}>No completed sets.</Text>}
        {sets.map(({ record }, index) => {
          const metrics = metricsInUnit(record, app.preferences!.weightUnit);
          const extras = record.actual.filter(item => !['weight', 'reps'].includes(item.code));
          const values = [metrics.weight ? `${weightText(metrics.weight.value)} ${metrics.weight.unit}` : '', metrics.reps ? `${metrics.reps} reps` : '', ...extras.map(item => `${weightText(item.value)} ${item.unit}`)].filter(Boolean);
          return <View key={record.id} style={s.gap}><Text style={[s.body, s.numbers]}>Set {index + 1} · {values.join(' × ') || 'No measurements'}</Text><Text style={s.caption}>{record.set_type}{record.review_state === 'check_me' ? ' · Needs review' : ''}</Text>{!!record.notes && <Text style={s.muted}>{record.notes}</Text>}</View>;
        })}
      </View>;
    })}
  </Screen>;
}
