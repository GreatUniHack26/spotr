import type { WorkoutEvent } from '@spotr/domain';
import { Redirect } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useWorkout } from '../App';
import { activityRows } from '../ui/activity';
import { Back, Button, Screen, s, Tabs } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';

function eventLabel(event: WorkoutEvent) {
  if (event.event_type === 'undo') return 'Last action undone';
  if (event.event_type === 'restore') return 'Action restored';
  const routine = event.payload.operations.find(op => op.op === 'routine.create');
  if (routine && 'name' in routine) return `Plan saved · ${routine.name}`;
  const start = event.payload.operations.find(op => op.op === 'workout.create');
  if (start?.op === 'workout.create' && start.routine_snapshot) return `Workout started · ${start.name}`;
  return event.payload.operations.map(op => {
    if (op.op === 'workout.create') return 'Workout started';
    if (op.op === 'block.put') return 'Exercise selected';
    if (op.op === 'set.put') return op.corrects_event_id ? 'Set corrected' : 'Set logged';
    if (op.op === 'workout.update' && op.status === 'completed') return 'Workout finished';
    return 'Workout updated';
  }).filter((label, i, labels) => labels.indexOf(label) === i).join(' · ');
}

export default function ActivityScreen() {
  const app = useWorkout();
  const rows = useMemo(() => activityRows(app.events), [app.events]);
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading activity…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  return <Screen voiceOverlay footer={<Tabs active="profile" />}>
    <Back href="/profile" label="Profile" />
    <View style={s.gap}><Text style={s.title} accessibilityRole="header">Activity</Text><Text style={s.muted}>Your recent activity, saved on this device.</Text></View>
    {app.phase === 'recording' && <Button label="Stop listening" onPress={() => { void app.stopVoice(); }} />}
    {!rows.length ? <View style={s.card}><Text style={s.heading}>No activity yet</Text>
      <Text style={s.muted}>Start an exercise on the Workout tab. Your sets and corrections will show up here.</Text></View> :
      rows.map(({ event, progress, restUpdated }) => <View key={event.id} style={s.gap}>
        <Text style={s.body}>{restUpdated ? 'Rest timer updated' : eventLabel(event)}</Text>
        <Text style={s.caption}>{new Date(event.occurred_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{event.event_type === 'command' ? ` · ${event.payload.source === 'voice' ? 'Voice' : event.payload.source === 'template' ? 'Plan' : 'Typed'}` : ''}</Text>
        {progress && <View style={s.gap}>
          <Text style={s.caption}>{progress.name} · Completed / planned</Text>
          {progress.exercises.map(exercise => <Text key={exercise.id} style={[s.body, s.numbers]}
            accessibilityLabel={`${exercise.name}, ${exercise.completed} of ${exercise.planned} planned sets completed`}>
            {`${exercise.name} · ${exercise.completed}/${exercise.planned} sets`}
          </Text>)}
        </View>}
        <View style={s.divider} />
      </View>)}
    {!!rows.length && <Text style={s.caption}>Showing the latest {rows.length} actions. Undo keeps the original action in your history.</Text>}
  </Screen>;
}
