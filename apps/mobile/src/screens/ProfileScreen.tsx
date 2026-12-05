import { profileSummary, type ComparisonSex } from '@spotr/domain';
import { Link, Redirect, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, Screen, s, Tabs } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';
import { bodyweightDraftKg, createBodyweightDraft, emptyProfile, presentBodyweightDraft, type ProfileSettings } from '../ui/profileSettings';
import { loadProfileSettings, saveProfileSettings } from '../ui/storage';
import { weightText } from '../workoutPresentation';
import { workoutVolumeKg } from '@spotr/domain';

export default function ProfileScreen() {
  const app = useWorkout();
  const unit = app.preferences?.weightUnit ?? 'kg';
  const [profile, setProfile] = useState<ProfileSettings>(emptyProfile);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [bodyweight, setBodyweight] = useState(() => createBodyweightDraft(null, unit));
  const shownBodyweight = presentBodyweightDraft(bodyweight, unit);
  const [sex, setSex] = useState<ComparisonSex | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [limit, setLimit] = useState(10);
  const [filter, setFilter] = useState<'all' | 'completed'>('all');
  const [section, setSection] = useState<'performance' | 'history'>('performance');
  const [finishConfirm, setFinishConfirm] = useState<string | null>(null);
  const [finishError, setFinishError] = useState('');
  useEffect(() => {
    let active = true;
    void loadProfileSettings().then(value => { if (active) { setProfile(value); setSex(value.comparisonSex); setReady(true); } })
      .catch(() => { if (active) setError('Could not load profile details. Reopen Profile to try again.'); });
    return () => { active = false; };
  }, []);
  const summary = useMemo(() => profileSummary(app.events, profile.bodyweightKg && profile.comparisonSex
    ? { bodyweightKg: profile.bodyweightKg, comparisonSex: profile.comparisonSex } : null), [app.events, profile]);
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading profile…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  const weight = (kg: number) => `${weightText(kg / (unit === 'lb' ? 0.45359237 : 1))} ${unit}`;
  const history = summary.history.filter(state => filter === 'all' || state.workout.status === 'completed');
  async function save() {
    const kg = bodyweightDraftKg(bodyweight);
    if (kg === null || kg < 20 || kg > 500 || !sex) {
      setError(`Enter a bodyweight from ${unit === 'kg' ? '20–500 kg' : '44.1–1102.3 lb'} and select a comparison category.`);
      return;
    }
    setSaving(true);
    try { const next = { bodyweightKg: kg, comparisonSex: sex }; await saveProfileSettings(next); setProfile(next); setEditing(false); setError(''); }
    catch { setError('Could not save profile details. Try again.'); }
    finally { setSaving(false); }
  }
  return <Screen voiceOverlay footer={<Tabs active="profile" />}>
    <View style={[s.header, styles.wrap]}><Text style={s.title} accessibilityRole="header">Profile</Text>
      <Link href="/activity" asChild><Pressable style={styles.link} accessibilityRole="button"><Text style={s.muted}>Activity log</Text></Pressable></Link></View>
    {!app.historyReady ? <View style={s.card}><Text style={s.muted} accessibilityLiveRegion="polite">{app.historyError ? 'Could not load workout history. Reopen the app to try again.' : 'Loading saved workouts…'}</Text></View> : <>
      <View style={styles.stats}>
        {[[summary.completedCount, 'Workouts'], [summary.totalSets, 'Sets'], [weight(summary.volumeKg), 'Volume']] .map(([value, label]) =>
          <View key={label} style={styles.stat}><Text style={[s.heading, s.numbers]}>{value}</Text><Text style={s.caption}>{label}</Text></View>)}
      </View>
      {summary.active && <View style={s.card}>
        <Text style={s.heading}>Workout in progress</Text>
        <Text style={s.muted}>{summary.active.sets.filter(item => item.record.status === 'completed').length} saved sets · not included in rankings yet</Text>
        <Button secondary label="Continue workout" onPress={() => router.push('/workout')} />
        {app.phase === 'recording' && <Button secondary label={app.cloudWakeListening ? 'Stop cloud listening' : 'Stop listening'} onPress={() => { void app.stopVoice(); }} />}
        {!finishConfirm || finishConfirm !== summary.active.streamId ? <Button label="Finish workout" disabled={app.disabled} onPress={() => setFinishConfirm(summary.active!.streamId)} /> : <>
          <Text style={s.body}>Finish and save this workout to your history?</Text>
          <Button label="Save finished workout" disabled={app.disabled} onPress={() => { void app.finishWorkout(finishConfirm).then(saved => { if (saved) { setFinishConfirm(null); setFinishError(''); } else setFinishError('Could not finish workout. Try again.'); }); }} />
          <Button secondary label="Keep training" disabled={app.phase === 'busy'} onPress={() => setFinishConfirm(null)} />
        </>}
        {!!finishError && <Text style={s.muted} accessibilityRole="alert">{finishError}</Text>}
        {!!app.pending && <Button secondary label="Review pending entry" onPress={() => router.push('/voice')} />}
      </View>}
      <View style={[s.row, styles.wrap]}>{(['performance', 'history'] as const).map(value => <Pressable key={value} style={[styles.choice, section === value && styles.selected]} accessibilityRole="button" accessibilityState={{ selected: section === value }} onPress={() => setSection(value)}><Text style={[s.body, styles.choiceText, section === value && { color: colors.ink }]}>{value === 'performance' ? 'Performance' : 'History'}</Text></Pressable>)}</View>
      {section === 'performance' && <View style={s.gap}>
        <Text style={s.heading} accessibilityRole="header">Muscle performance</Text>
        <Text style={s.muted}>Last 90 days · completed workouts</Text>
        <View style={s.card}>
          <View style={[s.spread, styles.wrap]}><Text style={[s.body, { flexGrow: 1, flexBasis: 140 }]}>Strength comparison</Text><Pressable disabled={!ready || saving} style={styles.link} accessibilityRole="button" accessibilityState={{ expanded: editing, disabled: !ready || saving }} onPress={() => { setBodyweight(createBodyweightDraft(profile.bodyweightKg, unit)); setSex(profile.comparisonSex); setEditing(!editing); setError(''); }}><Text style={s.accent}>{editing ? 'Close' : profile.bodyweightKg && profile.comparisonSex ? 'Edit details' : 'Set up'}</Text></Pressable></View>
          {!editing && <Text style={s.muted}>{profile.bodyweightKg && profile.comparisonSex ? `${weight(profile.bodyweightKg)} · ${profile.comparisonSex === 'male' ? 'Male' : 'Female'} reference` : 'Add bodyweight and a comparison category to see strength ranks.'}</Text>}
          {editing && <View style={s.gap}>
            <Text style={s.body}>Bodyweight ({unit})</Text>
            <TextInput style={s.input} value={shownBodyweight.value} onChangeText={value => setBodyweight({ ...shownBodyweight, value, sourceKg: null })} keyboardType="decimal-pad" accessibilityLabel={`Bodyweight in ${unit}`} placeholder={`Bodyweight in ${unit}`} placeholderTextColor={colors.quiet} editable={!saving} />
            <Text style={s.body}>Comparison category</Text>
            <View style={[s.row, styles.wrap]}>{(['male', 'female'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: sex === value, disabled: saving }} disabled={saving} onPress={() => setSex(value)} style={[styles.choice, sex === value && styles.selected]}><Text style={[s.body, styles.choiceText, sex === value && { color: colors.ink }]}>{value === 'male' ? 'Male' : 'Female'}</Text></Pressable>)}</View>
            <Text style={s.caption}>These categories match the published reference, not your gender identity. Details stay on this device and are not uploaded.</Text>
            <Button disabled={saving} label={saving ? 'Saving…' : 'Save comparison details'} onPress={() => { void save(); }} />
            <Button disabled={saving} secondary label="Clear comparison details" onPress={() => { setSaving(true); void saveProfileSettings(emptyProfile).then(() => { setProfile(emptyProfile); setSex(null); setEditing(false); setError(''); }).catch(() => setError('Could not clear profile details. Try again.')).finally(() => setSaving(false)); }} />
          </View>}
          {!!error && <Text style={s.muted} accessibilityRole="alert">{error}</Text>}
          {!ready && !error && <Text style={s.caption}>Loading comparison details…</Text>}
        </View>
        {summary.groups.map(group => <View key={group.id} style={styles.muscle}>
          <View style={[s.spread, styles.wrap]}><Text style={s.body}>{group.label}</Text><Text style={[s.badge, group.rank && s.accent]}>{group.rank?.tier ?? 'Unranked'}</Text></View>
          <Text style={s.muted}>{group.sets ? `${group.sets} ${group.sets === 1 ? 'set' : 'sets'} · ${weight(group.volumeKg)} volume` : 'No working sets logged'}</Text>
          {group.bestKg > 0 && <Text style={s.caption}>{group.benchmark} · {weight(group.bestKg)} estimated 1RM</Text>}
          {group.rank ? <>
            <Text style={s.caption}>{group.rank.percentileFloor ? `At least ${group.rank.percentileFloor}th percentile` : 'Below the 5th percentile'} · reference lifters</Text>
          </> : <Text style={s.caption}>{!group.benchmark ? 'No supported strength benchmark.' : !profile.bodyweightKg || !profile.comparisonSex ? 'Set up comparison details for a rank.' : `Log ${group.benchmark} for 1–10 reps to rank.`}</Text>}
        </View>)}
        {!!summary.unmappedSets && <Text style={s.caption}>{summary.unmappedSets} sets have no muscle mapping and are excluded from muscle totals.</Text>}
        <Button secondary label="How rankings work" onPress={() => router.push('/ranking-info')} />
      </View>}
      {section === 'history' && <>
      <Text style={s.heading} accessibilityRole="header">Previous workouts</Text>
      <View style={[s.row, styles.wrap]}>{(['all', 'completed'] as const).map(value => <Pressable key={value} style={[styles.choice, filter === value && styles.selected]} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => { setFilter(value); setLimit(10); }}><Text style={[s.body, styles.choiceText, filter === value && { color: colors.ink }]}>{value === 'all' ? 'All' : 'Completed'}</Text></Pressable>)}</View>
      {!history.length ? <View style={s.card}><Text style={s.heading}>No {filter === 'completed' ? 'completed ' : ''}workouts yet</Text><Text style={s.muted}>Finished workouts appear here with exercises, sets and volume.</Text><Button label={summary.active ? 'Continue workout' : 'Start a workout'} onPress={() => router.push('/workout')} /></View> : history.slice(0, limit).map(state => {
        const exercises = new Set(state.blocks.map(block => block.exercise_id)).size;
        const sets = state.sets.filter(set => set.record.status === 'completed').length;
        const names = [...new Set(state.blocks.map(block => block.exercise_name))].join(', ');
        return <Link key={state.streamId} href={{ pathname: '/workout-detail', params: { id: state.streamId } }} asChild><Pressable style={s.card} accessibilityRole="button" accessibilityLabel={`View ${state.workout.name || 'Workout'}, ${new Date(state.workout.started_at).toLocaleString()}, ${names || 'no exercises'}, ${sets} ${sets === 1 ? 'set' : 'sets'}`}>
          <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>{state.workout.name || 'Workout'}</Text><Text style={s.muted}>›</Text></View>
          <Text style={s.muted}>{new Date(state.workout.started_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · {state.workout.status === 'abandoned' ? 'Abandoned' : 'Completed'}</Text>
          {!!names && <Text style={s.muted}>{names}</Text>}
          <Text style={s.caption}>{exercises} {exercises === 1 ? 'exercise' : 'exercises'} · {sets} {sets === 1 ? 'set' : 'sets'} · {weight(workoutVolumeKg(state))} volume</Text>
        </Pressable></Link>;
      })}
      {history.length > limit && <Button secondary label="Load more workouts" onPress={() => setLimit(value => value + 10)} />}
      </>}
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  link: { minHeight: 48, maxWidth: '100%', flexShrink: 1, justifyContent: 'center', paddingHorizontal: 4 },
  wrap: { flexWrap: 'wrap' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { flexGrow: 1, flexBasis: 140, paddingVertical: 18, paddingHorizontal: 12, gap: 6, backgroundColor: '#101012', borderRadius: 20 },
  muscle: { paddingVertical: 16, gap: 8, borderBottomWidth: 1, borderColor: colors.line },
  choice: { minHeight: 48, flexGrow: 1, flexBasis: 140, padding: 12, borderRadius: 24, backgroundColor: '#19191B', alignItems: 'center', justifyContent: 'center' },
  choiceText: { maxWidth: '100%', flexShrink: 1, textAlign: 'center' },
  selected: { backgroundColor: colors.lime },
});
