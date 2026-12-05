import type { WorkoutEvent } from '@spotr/domain';
import { Redirect } from 'expo-router';
import { Text, View } from 'react-native';
import { useWorkout } from '../App';
import { recentWorkoutActions } from '../ui/activity';
import { Back, Button, Screen, s, Tabs } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';

function eventLabel(event: WorkoutEvent) {
  if (event.event_type === 'undo') return 'Last action undone';
  if (event.event_type === 'restore') return 'Action restored';
  return event.payload.operations.map(op => {
    if (op.op === 'workout.create') return 'Workout started';
    if (op.op === 'block.put') return 'Exercise selected';
    if (op.op === 'set.put') return op.corrects_event_id ? 'Set corrected' : 'Set logged';
    return 'Workout updated';
  }).filter((label, i, labels) => labels.indexOf(label) === i).join(' · ');
}

export default function Activity() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading activity…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  const actions = recentWorkoutActions(app.events);
  return <Screen footer={<Tabs active="activity" />}>
    <Back label="Workout" />
    <View style={s.gap}><Text style={s.title} accessibilityRole="header">Every set counts.</Text><Text style={s.muted}>Your recent activity, saved on this device.</Text></View>
    {app.phase === 'recording' && <Button label="Stop listening" onPress={() => { void app.stopVoice(); }} />}
    {!actions.length ? <View style={[s.card, { marginTop: 24 }]}><Text style={s.heading}>Nothing logged. Yet.</Text>
      <Text style={s.muted}>Start an exercise on the Workout tab. Your sets and corrections will show up here.</Text></View> :
      actions.map(event => <View key={event.id} style={s.gap}>
        <Text style={s.body}>{eventLabel(event)}</Text>
        <Text style={s.caption}>{new Date(event.occurred_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{event.event_type === 'command' ? ` · ${event.payload.source === 'voice' ? 'Voice' : 'Typed'}` : ''}</Text>
        <View style={s.divider} />
      </View>)}
    {!!actions.length && <Text style={s.caption}>Showing the latest {actions.length} actions. Undo keeps the original action in your history.</Text>}
  </Screen>;
}
