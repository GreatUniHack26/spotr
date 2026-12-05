import { matchImportedExercise, parseWorkoutCsv, type ImportedRoutine, type ImportedSet, type SavedRoutine } from '@spotr/domain';
import { Redirect } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { openStore } from '../data';
import { fetchHevyRoutines } from '../data/hevyRoutines';
import { pickWorkoutCsv } from '../data/pickWorkoutCsv';
import { Back, Button, colors, Screen, s } from '../ui/components';
import { canOpenWorkout } from '../ui/preferences';
import { RoutineEditor } from '../ui/RoutineEditor';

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
  const [source, setSource] = useState<'hevy' | 'csv' | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [unit, setUnit] = useState(preferredUnit);
  const [preview, setPreview] = useState<ImportedRoutine[]>([]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [saved, setSaved] = useState<SavedRoutine[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const operating = useRef(false);

  useEffect(() => {
    let active = true;
    void openStore().then(store => store.listImportedRoutines()).then(
      routines => { if (active) setSaved(routines); },
      () => { if (active) setError('Could not open saved routines.'); },
    );
    return () => { active = false; request.current?.abort(); };
  }, []);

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
      changeSource(null);
      setStatus(`Imported ${imported.length} ${imported.length === 1 ? 'routine' : 'routines'}.`);
    });
  }

  return <Screen>
    <Back label="Workout" />
    <Text style={s.title} accessibilityRole="header">Routines</Text>
    <RoutineEditor />
    {!saved?.length && (source === null ? <View style={s.gap}>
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
          <Text style={s.body}>Strong export units: {unit === 'kg' ? 'kg / km' : 'lb / mi'}</Text>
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
    </>)}
    {!!(error || status || busy) && <Text style={s.muted} accessibilityLiveRegion="polite">{error || status || 'Working…'}</Text>}
    <View style={s.divider} />
    <Text style={s.heading} accessibilityRole="header">Imported routines</Text>
    {saved?.length === 0 && <Text style={s.muted}>No imported routines yet.</Text>}
    {saved?.map(routine => <View key={routine.id} style={s.gap}>
      <Button secondary label={routine.name} onPress={() => setExpanded(previous => previous === routine.id ? null : routine.id)} />
      {expanded === routine.id && <SavedRoutineDetails routine={routine} />}
    </View>)}
  </Screen>;
}

function SavedRoutineDetails({ routine }: { routine: SavedRoutine }) {
  const units: Record<string, string> = { rep: 'reps' };
  return <View style={s.card}>
    {!!routine.notes && <Text style={s.muted}>{routine.notes}</Text>}
    {routine.blocks.map(block => <View key={block.id} style={s.gap}>
      <Text style={s.body}>{block.exercise_name}{block.group_id ? ' · Superset' : ''}</Text>
      {!!block.notes && <Text style={s.muted}>{block.notes}</Text>}
      {routine.sets.filter(set => set.block_id === block.id).map(set => <Text key={set.id} style={s.caption}>
        {[`Set ${set.position + 1}`, set.set_type !== 'working' && set.set_type,
          ...set.targets.map(target => target.code === 'rpe' ? `RPE ${target.value}`
            : `${target.value} ${units[target.unit] ?? target.unit}${target.code === 'rest' || target.code === 'assistance' ? ` ${target.code}` : ''}`),
          set.notes].filter(Boolean).join(' · ')}
      </Text>)}
    </View>)}
  </View>;
}
