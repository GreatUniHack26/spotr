import { matchImportedExercise, parseWorkoutCsv, type ImportedRoutine, type ImportedSet, type SavedRoutine } from '@spotr/domain';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { openStore } from '../data';
import { fetchHevyRoutines } from '../data/hevyRoutines';
import { pickWorkoutCsv } from '../data/pickWorkoutCsv';
import { Button, colors, Screen, s, Tabs, Wordmark } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';
import { RoutineEditor } from '../ui/RoutineEditor';
import { ExercisePicker } from '../ui/WorkoutLog';

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Could not load routines.';
const switchColors = { false: '#353538', true: colors.lime };

export default function RoutinesScreen() {
  const app = useWorkout();
  if (!app.preferences) return <Screen><Text style={s.muted}>Loading routines…</Text></Screen>;
  if (!canOpenWorkout(app.preferences, app.activationRequired)) return <Redirect href="/onboarding" />;
  return <Routines preferredUnit={app.preferences.weightUnit} />;
}

function describeSet(set: ImportedSet) {
  return [
    set.type !== 'working' && set.type,
    set.reps !== undefined && `${set.reps} reps`,
    set.weight && `${set.weight.value} ${set.weight.unit}`,
    set.assistance && `${set.assistance.value} ${set.assistance.unit} assistance`,
    set.rest !== undefined && `${set.rest} s rest`,
    set.duration !== undefined && `${set.duration} s`,
    set.distance !== undefined && `${set.distance} m`,
    set.rpe !== undefined && `RPE ${set.rpe}`,
  ].filter(Boolean).join(' · ');
}

function Routines({ preferredUnit }: { preferredUnit: 'kg' | 'lb' }) {
  const app = useWorkout();
  const [importOpen, setImportOpen] = useState(false);
  const [source, setSource] = useState<'hevy' | 'csv' | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [unit, setUnit] = useState(preferredUnit);
  const [preview, setPreview] = useState<ImportedRoutine[]>([]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [saved, setSaved] = useState<SavedRoutine[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const operating = useRef(false);

  useEffect(() => {
    let active = true;
    void openStore().then(store => store.listImportedRoutines()).then(
      routines => { if (active) setSaved(routines); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; request.current?.abort(); };
  }, [reload]);

  async function run(action: () => Promise<void>) {
    if (operating.current) return;
    operating.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try { await action(); } catch (error) { setError(errorMessage(error)); }
    finally { operating.current = false; setBusy(false); }
  }

  function clearPreview() {
    setPreview([]);
    setSelected(new Set());
    setError('');
    setStatus('');
  }

  function showPreview(routines: ImportedRoutine[]) {
    setPreview(routines);
    setSelected(new Set(routines.map((_, i) => i)));
    if (!routines.length) setStatus('No routines found.');
  }

  function changeSource(next: typeof source) {
    setSource(next);
    setApiKey('');
    clearPreview();
  }

  function loadHevy() {
    void run(async () => {
      const controller = new AbortController();
      request.current = controller;
      const key = apiKey.trim();
      setApiKey('');
      try { showPreview(await fetchHevyRoutines(key, controller.signal)); }
      finally { request.current = null; }
    });
  }

  function pickCsv() {
    void run(async () => {
      const contents = await pickWorkoutCsv();
      if (contents !== null) showPreview(parseWorkoutCsv(contents, unit));
    });
  }

  function confirmImport() {
    void run(async () => {
      const store = await openStore();
      const imported = await store.importRoutines(preview.filter((_, i) => selected.has(i)));
      setSaved(previous => [...imported, ...(previous ?? [])]);
      setImportOpen(false);
      changeSource(null);
      setStatus(`Imported ${imported.length} ${imported.length === 1 ? 'routine' : 'routines'}.`);
    });
  }

  function closeImport() {
    if (operating.current) return;
    changeSource(null);
    setImportOpen(false);
  }

  const activeWorkout = app.state?.workout.status === 'active' && !app.state.archived;
  return <Screen voiceOverlay footer={<Tabs active="workout" />}>
    <View style={s.header}>
      <Wordmark />
      <Pressable accessibilityRole="button" accessibilityLabel="Import routines" accessibilityState={{ disabled: !saved }}
        disabled={!saved} style={[styles.headerButton, !saved && s.disabled]}
        onPress={() => { setUnit(preferredUnit); changeSource(null); setImportOpen(true); }}>
        <Text style={[s.body, s.accent]}>↓ Import</Text>
      </Pressable>
    </View>
    <View style={{ gap: 8 }}><Text style={s.caption}>WORKOUT</Text><Text style={s.title} accessibilityRole="header">Routines</Text></View>
    <View style={s.gap}>
      <Button label={activeWorkout ? 'Resume workout' : 'Start empty workout'} onPress={() => router.push('/workout')} />
    </View>
    <ExercisePicker label="Exercise library" onSelected={() => router.push('/workout')} />
    <RoutineEditor />
    {loadError ? <View style={s.card}>
      <Text style={s.heading}>Could not load routines</Text>
      <Text style={s.muted}>Your saved routines could not be opened. Try again.</Text>
      <Button secondary label="Retry loading routines" onPress={() => { setLoadError(false); setReload(previous => previous + 1); }} />
    </View> : saved === null ? <Text style={s.muted} accessibilityLiveRegion="polite">Loading routines…</Text>
      : saved.length === 0 ? <View style={s.card}>
        <View style={styles.emptyIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.plusStroke} /><View style={[styles.plusStroke, { transform: [{ rotate: '90deg' }] }]} />
        </View>
        <Text style={s.heading}>No imported routines yet</Text>
        <Text style={s.muted}>Import routines from Hevy or a Hevy / Strong CSV export.</Text>
      </View> : <View style={s.gap}>
        {saved.map(routine => <View key={routine.id} style={s.card}>
          <View style={s.spread}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.heading} accessibilityRole="header">{routine.name}</Text>
              <Text style={s.caption}>{routine.blocks.length} {routine.blocks.length === 1 ? 'exercise' : 'exercises'} · {routine.sets.length} {routine.sets.length === 1 ? 'set' : 'sets'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${expanded === routine.id ? 'Hide' : 'Show'} set targets for ${routine.name}`}
              accessibilityState={{ expanded: expanded === routine.id }} style={styles.expand}
              onPress={() => setExpanded(previous => previous === routine.id ? null : routine.id)}>
              <Text style={s.body}>{expanded === routine.id ? '−' : '+'}</Text>
            </Pressable>
          </View>
          <SavedRoutineDetails routine={routine} expanded={expanded === routine.id} />
        </View>)}
      </View>}
    {!!status && !importOpen && <Text style={s.muted} accessibilityLiveRegion="polite">{status}</Text>}
    <Modal visible={importOpen} animationType="slide" onRequestClose={closeImport}>
      <Screen>
        <View style={s.header}>
          <Text style={[s.heading, { flex: 1 }]} accessibilityRole="header">Import routines</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close import" disabled={busy} style={[styles.headerButton, busy && s.disabled]} onPress={closeImport}>
            <Text style={s.body}>Close</Text>
          </Pressable>
        </View>
    {source === null ? <View style={s.gap}>
      <Button label="Import from Hevy" onPress={() => changeSource('hevy')} disabled={busy || !saved} />
      <Button secondary label="Import a workout CSV" onPress={() => changeSource('csv')} disabled={busy || !saved} />
    </View> : <>
      {!preview.length && (source === 'hevy' ? <View style={s.gap}>
        <Text style={s.heading}>Import from Hevy</Text>
        <Text style={s.muted}>Paste your Hevy Pro API key from Hevy’s developer settings. The key is sent only to Hevy and is not saved.</Text>
        <TextInput style={s.input} accessibilityLabel="Hevy API key" placeholder="Hevy API key" placeholderTextColor={colors.quiet}
          value={apiKey} onChangeText={setApiKey} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy} />
        <Button label="Load routines" onPress={loadHevy} disabled={busy || !apiKey.trim()} />
      </View> : <View style={s.gap}>
        <Text style={s.heading}>Import a workout CSV</Text>
        <Text style={s.muted}>Choose a Hevy or Strong export. The latest workout with each name becomes a routine; workout history is not imported.</Text>
        <View style={s.spread}>
          <Text style={[s.body, { flex: 1 }]}>Strong export units: {unit === 'kg' ? 'kg / km' : 'lb / mi'}</Text>
          <Switch value={unit === 'lb'} onValueChange={imperial => setUnit(imperial ? 'lb' : 'kg')} disabled={busy}
            accessibilityLabel="Use pounds and miles for Strong CSV" trackColor={switchColors} thumbColor={colors.text} />
        </View>
        <Button label="Choose CSV file" onPress={pickCsv} disabled={busy} />
      </View>)}
      {preview.length > 0 && <>
        <Text style={s.heading} accessibilityRole="header">Preview import</Text>
        {preview.map((routine, i) => <View key={i} style={s.card}>
          <View style={s.spread}>
            <Text style={[s.heading, { flex: 1 }]}>{routine.name}</Text>
            <Switch value={selected.has(i)} accessibilityLabel={`Import ${routine.name}`} trackColor={switchColors}
              thumbColor={colors.text} disabled={busy} onValueChange={checked => setSelected(previous => {
                const next = new Set(previous);
                if (checked) next.add(i); else next.delete(i);
                return next;
              })} />
          </View>
          {!!routine.notes && <Text style={s.muted}>{routine.notes}</Text>}
          {routine.exercises.map((exercise, j) => {
            const match = matchImportedExercise(exercise.name);
            return <View key={j} style={s.gap}>
              <Text style={s.body}>{match?.name ?? exercise.name}</Text>
              <Text style={s.caption}>{exercise.sets.length} {exercise.sets.length === 1 ? 'set' : 'sets'}
                {!match ? ' · Custom exercise' : ''}{exercise.superset !== undefined ? ' · Superset' : ''}</Text>
              {!!exercise.notes && <Text style={s.muted}>{exercise.notes}</Text>}
              {exercise.sets.map((set, k) => <Text key={k} style={s.caption}>
                {[`Set ${k + 1}`, describeSet(set), set.notes].filter(Boolean).join(' · ')}
              </Text>)}
            </View>;
          })}
        </View>)}
        <Button label={`Import ${selected.size} ${selected.size === 1 ? 'routine' : 'routines'}`} onPress={confirmImport}
          disabled={busy || selected.size === 0} />
      </>}
      <Button secondary label="Cancel import" disabled={busy} onPress={() => changeSource(null)} />
    </>}
    {!!(error || status || busy) && <Text style={s.muted} accessibilityLiveRegion="polite">{error || status || 'Working…'}</Text>}
      </Screen>
    </Modal>
  </Screen>;
}

function SavedRoutineDetails({ routine, expanded }: { routine: SavedRoutine; expanded: boolean }) {
  const units: Record<string, string> = { rep: 'reps' };
  return <View style={s.gap}>
    {!!routine.notes && <Text style={s.muted}>{routine.notes}</Text>}
    {routine.blocks.map(block => <View key={block.id} style={s.gap}>
      <View style={s.row}><Text style={[s.caption, styles.setCount]}>{routine.sets.filter(set => set.block_id === block.id).length} ×</Text><Text style={[s.body, { flex: 1 }]}>{block.exercise_name}{block.group_id ? ' · Superset' : ''}</Text></View>
      {expanded && !!block.notes && <Text style={s.muted}>{block.notes}</Text>}
      {expanded && routine.sets.filter(set => set.block_id === block.id).map(set => <Text key={set.id} style={s.caption}>
        {[`Set ${set.position + 1}`, set.set_type !== 'working' && set.set_type,
          ...set.targets.map(target => target.code === 'rpe' ? `RPE ${target.value}`
            : `${target.value} ${units[target.unit] ?? target.unit}${target.code === 'rest' || target.code === 'assistance' ? ` ${target.code}` : ''}`),
          set.notes].filter(Boolean).join(' · ')}
      </Text>)}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  emptyIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#202815' },
  plusStroke: { position: 'absolute', width: 18, height: 2, borderRadius: 1, backgroundColor: colors.lime },
  headerButton: { minHeight: 48, minWidth: 72, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 999 },
  expand: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#19191B' },
  setCount: { minWidth: 32, fontVariant: ['tabular-nums'] },
});
