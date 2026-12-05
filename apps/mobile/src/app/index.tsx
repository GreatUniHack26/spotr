import { metricsFor } from '@spotr/domain';
import { Link, Redirect } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Tabs, Waveform, Wordmark } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';

export default function WorkoutScreen() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Wordmark /><Text style={s.muted}>Getting your workout ready…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  const { state, phase } = app;
  const recording = phase === 'recording';
  const sets = state?.sets.length ?? 0;
  return <Screen footer={<Tabs active="workout" />}>
    <View style={s.header}><Wordmark /><Text style={s.badge}>Saved on this device</Text></View>
    <View style={[s.gap, { paddingTop: 12 }]}>
      <Text style={s.caption}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      <Text style={s.title} accessibilityRole="header">{state ? 'Stay in the set.' : 'Your next set.'}{"\n"}<Text style={s.accent}>{state ? 'We’ll keep count.' : 'Not in your notes.'}</Text></Text>
    </View>
    {!state ? <View style={styles.empty}>
      <Image source={require('../../assets/brand-bubble.png')} style={{ width: 160, height: 160 }} resizeMode="contain" accessible={false} />
      <Text style={s.heading}>A fresh start.</Text>
      <Text style={[s.muted, { textAlign: 'center' }]}>Say or type “start bench press”.{"\n"}Then call out your first set.</Text>
    </View> : <View style={s.gap}>
      <View style={s.spread}><Text style={s.heading}>Your workout</Text><Text style={[s.caption, s.numbers]}>{sets} {sets === 1 ? 'set' : 'sets'} · {state.blocks.length} {state.blocks.length === 1 ? 'exercise' : 'exercises'}</Text></View>
      {state.blocks.length === 0 && <Text style={s.muted}>Workout started. Say an exercise to begin logging.</Text>}
      {state.blocks.map(block => <View key={block.id} style={[s.card, { padding: 20, gap: 16 }]}>
        <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>{block.exercise_name}</Text>
          {state.activeBlock?.id === block.id && <Text style={s.caption}>Current</Text>}</View>
        {state.sets.filter(set => set.record.block_id === block.id).map(({ record }, i) => {
          const { reps, weight } = metricsFor(record);
          return <View key={record.id} style={styles.setRow}>
            <Text style={s.muted}>Set {i + 1}</Text>
            <View style={{ alignItems: 'flex-end', flex: 1 }}><Text style={[s.heading, s.numbers, record.review_state === 'check_me' && s.accent]}>
              {weight ? `${weight.value} ${weight.unit} × ` : ''}{reps ?? '—'}{weight ? '' : ' reps'}</Text>
              {record.review_state === 'check_me' && <Text style={[s.caption, s.accent]}>Check this set</Text>}
            </View>
          </View>;
        })}
        {!state.sets.some(set => set.record.block_id === block.id) && <Text style={s.muted}>Ready for your first set.</Text>}
      </View>)}
    </View>}
    {!!app.pending && <View style={styles.confirm} accessibilityLiveRegion="polite">
      <Text style={[s.heading, s.accent]}>Does that look right?</Text><Text style={s.body}>{app.pending}</Text>
      <Button label="Confirm command" onPress={() => { void app.accept(); }} disabled={phase === 'busy'} />
      <Button label="Discard" secondary onPress={app.cancel} disabled={phase === 'busy'} />
    </View>}
    <View style={[s.card, recording && { borderColor: '#58791B' }]}>
      <View style={s.spread}><Text style={s.heading}>{recording ? 'Listening.' : phase === 'busy' ? 'One moment.' : 'Say it. Log it.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={app.preferences.feedbackEnabled ? 'Mute sound feedback' : 'Enable sound feedback'}
          onPress={app.toggleFeedback} style={styles.soundButton}><Text style={s.caption}>Sound {app.preferences.feedbackEnabled ? 'on' : 'off'}</Text></Pressable>
      </View>
      {recording && <Waveform active />}
      <Text style={s.muted} accessibilityLiveRegion="polite">{app.status}</Text>
      {!!app.transcript && <Text style={s.body}>“{app.transcript}”</Text>}
      {!!app.parsed && <Text style={s.caption}>{app.parsed}</Text>}
      <Button label={recording ? 'Stop listening  ■' : phase === 'starting' ? 'Starting microphone…' : phase === 'busy' ? 'Processing…' : 'Listen  ●'}
        disabled={app.voiceDisabled} onPress={() => { void (recording ? app.stopVoice() : app.startVoice()); }} />
      <Text style={[s.caption, { textAlign: 'center' }]}>{recording ? app.handsFree ? `Say “${app.wakePhrase}” before each command.` : 'A pause ends your command. Tap to stop sooner.' : 'Mic access only when you choose to listen.'}</Text>
    </View>
    <View style={s.gap}>
      <Text style={s.heading}>Or type it.</Text>
      <TextInput style={s.input} placeholder={state?.activeBlock ? '60 kg for 8' : 'Start bench press'} placeholderTextColor={colors.quiet}
        accessibilityLabel="Workout command" value={app.input} onChangeText={app.setInput} editable={!app.disabled}
        onSubmitEditing={() => { void app.submit(); }} returnKeyType="send" autoCorrect={false} />
      <Button label="Log command  →" secondary disabled={app.disabled || !app.input.trim()} onPress={() => { void app.submit(); }} />
      <Text style={s.caption}>“Same again” repeats your last set. “That was 7 reps” corrects it. “Undo” takes it back.</Text>
    </View>
    <Link href="/settings" style={[s.muted, { minHeight: 44, paddingVertical: 12, textAlign: 'center' }]}>Voice & privacy settings  ↗</Link>
  </Screen>;
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: 8, paddingBottom: 4 },
  setRow: { minHeight: 56, padding: 14, borderRadius: 14, backgroundColor: '#1A1A1D', flexDirection: 'row', alignItems: 'center', gap: 16 },
  confirm: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#7BA326', backgroundColor: '#131B05', borderRadius: 24, padding: 20, gap: 14 },
  soundButton: { minWidth: 70, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
});
