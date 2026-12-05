import { defaultExerciseCatalogue, plannedReps, type Exercise, type Projection, type SetRecord } from '@spotr/domain';
import { exerciseNameKey, exerciseNameMatches, searchExercises } from '@spotr/domain/exerciseLookup';
import type { CustomEquipment } from '@spotr/domain/loadGuidance';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { openStore } from '../data';
import { Button, colors, s } from './components';
import { EquipmentOptions, ExerciseLabel } from './ExerciseLabel';
import { ExerciseRestPicker } from './ExerciseRestPicker';
import { exerciseSetRows, historicalTargetWeight, metricsInUnit, nextPlannedWeight, plannedRepTargetText, weightText, type WeightUnit } from '../workoutPresentation';

/** Always derives the current exercise from the event projection, including voice switches. */
export function CurrentExercise({ compact = false }: { compact?: boolean }) {
  const app = useWorkout();
  const block = app.state?.activeBlock;
  const streamId = app.state?.streamId;
  const unit = app.preferences?.weightUnit ?? 'kg';
  const planned = block && app.state ? nextPlannedWeight(app.state, new Set([block.id])) : undefined;
  const exerciseId = block?.exercise_id;
  const explicitWeight = app.workingWeight ?? planned;
  const targetWeight = useMemo(() => explicitWeight ?? (exerciseId && streamId ?
    historicalTargetWeight(exerciseId, app.events, streamId, unit) : undefined), [app.events, exerciseId, explicitWeight, streamId, unit]);
  if (!block || !app.state) return null;
  const targetText = plannedRepTargetText(app.state, block.id) ?? app.activeTarget;
  return <View style={styles.exercise} accessibilityLiveRegion="polite">
    <View style={{ gap: 4 }}>
      <ExerciseLabel key={block.exercise_id} id={block.exercise_id} name={block.exercise_name} labelStyle={[s.heading, s.accent]}
        weight={targetWeight && { ...targetWeight, value: Number(targetWeight.value.toFixed(2)) }} editable={!compact} />
      {!!targetText && <Text style={s.caption}>{targetText}</Text>}
      {!compact && <ExerciseRestPicker key={block.id} exerciseName={block.exercise_name} restSeconds={block.restSeconds}
        disabled={app.disabled} onChange={seconds => { void app.setExerciseRest(block.id, seconds); }} />}
    </View>
    <SetTable state={app.state} exerciseId={block.exercise_id} unit={app.preferences?.weightUnit ?? 'kg'} compact={compact} />
    {!compact && <QuickSet key={block.id} />}
  </View>;
}

export function SetTable({ state, exerciseId, unit, compact = false }: { state: Projection; exerciseId: string; unit: WeightUnit; compact?: boolean }) {
  const all = exerciseSetRows(state, exerciseId);
  const visible = compact ? all.slice(-2) : all;
  return <View style={{ gap: 6 }}>
    {!compact && <View style={styles.columns}><Text style={[s.caption, styles.setNumber]}>Set</Text><Text style={[s.caption, styles.previous]}>Previous</Text>
      <Text style={[s.caption, styles.metric]}>Weight ({unit})</Text><Text style={[s.caption, styles.metric]}>Reps</Text><Text style={styles.tickSpace} /></View>}
    {visible.map(({ record, previous }, index) => <SetLine key={`${record.id}-${JSON.stringify(record.actual)}-${record.review_state}`}
      record={record} number={all.length - visible.length + index + 1} compact={compact} unit={unit} previous={previous} />)}
  </View>;
}

function SetLine({ record, number, previous, compact, unit }: { record: SetRecord; number: number; previous?: SetRecord; compact: boolean; unit: WeightUnit }) {
  const { reps, weight } = metricsInUnit(record, unit);
  const planned = record.status === 'planned';
  const prior = previous?.status === 'completed' ? metricsInUnit(previous, unit) : null;
  const [entry] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (reduce || !mounted) return;
      entry.setValue(0);
      Animated.spring(entry, { toValue: 1, stiffness: 400, damping: 32, mass: 1, useNativeDriver: true }).start();
    });
    return () => { mounted = false; entry.stopAnimation(); };
  }, [entry]);
  return <Animated.View style={[styles.columns, styles.setRow, { opacity: entry, transform: [{ translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
    <Text style={[s.muted, s.numbers, styles.setNumber]}>{number}</Text>
    {!compact && <Text style={[s.caption, s.numbers, styles.previous]}>{prior ? `${prior.weight ? `${weightText(prior.weight.value)} ${unit}` : '—'} × ${prior.reps ?? '—'}` : '—'}</Text>}
    <Text accessibilityLabel={weight ? `${weightText(weight.value)} ${unit}` : undefined} style={[s.body, s.numbers, styles.metric]}>{weight ? weightText(weight.value) : '—'}</Text>
    <Text style={[s.body, s.numbers, styles.metric]}>{planned ? plannedReps(record) : reps}</Text>
    <Text accessibilityLabel={planned ? 'Planned set' : record.review_state === 'check_me' ? 'Check this set' : 'Saved'} style={[styles.tickSpace, s.accent]}>{planned ? '○' : record.review_state === 'check_me' ? '?' : '✓'}</Text>
  </Animated.View>;
}

function QuickSet() {
  const app = useWorkout();
  const [weight, setWeight] = useState<string | null>(null);
  const [reps, setReps] = useState('');
  const unit = app.preferences?.weightUnit ?? 'kg';
  const working = app.workingWeight;
  const suggestedWeight = working ? weightText(working.unit === unit ? working.value :
    unit === 'kg' ? working.value * 0.45359237 : working.value / 0.45359237) : '';
  const weightInput = weight ?? suggestedWeight;
  const normalizedWeight = weightInput.trim().replace(',', '.');
  const valid = /^\d+(\.\d+)?$/.test(normalizedWeight) && Number.isFinite(Number(normalizedWeight)) && /^\d+$/.test(reps) && Number(reps) > 0;
  async function save() {
    if (valid && await app.submitIntent({ kind: 'log', metrics: { weight: weight === null && working ? working :
      { value: Number(normalizedWeight), unit }, reps: Number(reps) } })) { setWeight(null); setReps(''); }
  }
  return <View style={{ gap: 8 }}>
    <View style={[styles.columns, styles.draftRow]}>
      <Text style={[s.body, styles.setNumber]}>+</Text><Text style={[s.caption, styles.previous]}>New</Text>
      <TextInput value={weightInput} onChangeText={setWeight} accessibilityLabel="Set weight" keyboardType="decimal-pad" placeholder={unit} placeholderTextColor={colors.quiet} style={[styles.metric, styles.numberInput]} editable={!app.disabled} />
      <TextInput value={reps} onChangeText={setReps} accessibilityLabel="Set reps" keyboardType="number-pad" placeholder="Reps" placeholderTextColor={colors.quiet} style={[styles.metric, styles.numberInput]} editable={!app.disabled} />
      <Pressable accessibilityRole="button" accessibilityLabel="Save set" disabled={app.disabled || !valid} onPress={save} style={[styles.tickSpace, styles.saveSet, (!valid || app.disabled) && { opacity: 0.35 }]}><Text style={s.accent}>✓</Text></Pressable>
    </View>
    <View style={s.spread}><Pressable accessibilityRole="button" accessibilityLabel={`Weight unit ${unit}. Switch unit`} disabled={app.disabled} onPress={() => { void app.updatePreferences({ weightUnit: unit === 'kg' ? 'lb' : 'kg' }); }} style={styles.unit}><Text style={s.caption}>{unit} ⇅</Text></Pressable><Pressable accessibilityRole="button" disabled={app.disabled || !valid} onPress={save} style={styles.addSet}><Text style={valid && !app.disabled ? s.accent : s.caption}>+ Add set</Text></Pressable></View>
  </View>;
}

export function ExercisePicker({ label, onSelected }: { label?: string; onSelected?: () => void } = {}) {
  const app = useWorkout();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState<Exercise[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [equipment, setEquipment] = useState<CustomEquipment>('unknown');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    void openStore().then(store => store.listCustomExercises()).then(exercises => {
      if (active) { setCustom(exercises); setReady(true); }
    }, () => { if (active) setError('Custom exercises could not be loaded.'); });
    return () => { active = false; };
  }, [open]);
  const catalogue = useMemo(() => [...defaultExerciseCatalogue, ...custom].sort((a, b) => a.name.localeCompare(b.name)), [custom]);
  const results = useMemo(() => searchExercises(query, catalogue), [query, catalogue]);
  const name = query.trim().replace(/\s+/g, ' ');
  const canCreate = ready && !!exerciseNameKey(name) && !exerciseNameMatches(name, catalogue).length;
  const disabled = app.disabled || saving;
  async function select(exercise: Exercise) {
    if (await app.submitIntent({ kind: 'start', exercise })) { setOpen(false); onSelected?.(); }
    else setError('Could not select that exercise. Try again.');
  }
  async function create() {
    if (!canCreate || disabled) return;
    setSaving(true);
    setError('');
    try {
      const store = await openStore();
      const exercise = await store.createCustomExercise(name, equipment);
      setCreating(false);
      setCustom(await store.listCustomExercises());
      await select(exercise);
    } catch {
      setError('Could not create the exercise. Try again.');
    } finally {
      setSaving(false);
    }
  }
  return <>
    <Button label={label ?? (app.state?.activeBlock ? 'Switch exercise  +' : 'Choose an exercise  +')} secondary disabled={app.disabled}
      onPress={() => { setQuery(''); setError(''); setReady(false); setCreating(false); setEquipment('unknown'); setOpen(true); }} />
    <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>
      <View style={styles.backdrop}><View accessibilityViewIsModal style={styles.sheet}>
        <View style={s.spread}><Text style={s.heading}>{creating ? 'Create exercise' : 'Choose an exercise'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close exercise picker" onPress={() => setOpen(false)} style={styles.dismiss}><Text style={s.body}>✕</Text></Pressable></View>
        {creating ? <>
          <Text style={s.body}>{name}</Text>
          <View style={{ gap: 8 }}>
            <Text style={s.caption}>Equipment</Text>
            <EquipmentOptions value={equipment} onChange={setEquipment} disabled={saving} />
          </View>
          <Button label="Create exercise" onPress={() => { void create(); }} disabled={disabled} />
          <Button label="Back to search" secondary disabled={saving} onPress={() => setCreating(false)} />
        </> : <>
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search exercises" placeholder="Search exercises" placeholderTextColor={colors.quiet} style={s.input} autoCorrect={false} maxLength={100} />
          {canCreate && <Button label={`Create exercise: ${name}`} disabled={disabled} secondary onPress={() => setCreating(true)} />}
          <FlatList data={results} keyExtractor={exercise => exercise.id} keyboardShouldPersistTaps="handled" style={{ maxHeight: 360 }}
            renderItem={({ item: exercise }) => <View style={styles.option}><ExerciseLabel id={exercise.id} name={exercise.name}
              disabled={disabled} onSelect={() => { void select(exercise); }} /></View>}
            ListEmptyComponent={<Text style={s.muted}>No matching exercises.</Text>} />
        </>}
        {!!error && <Text style={s.caption} accessibilityLiveRegion="polite">{error}</Text>}
      </View></View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  exercise: { gap: 18 },
  columns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  setNumber: { width: 28, textAlign: 'center' },
  previous: { width: 60, textAlign: 'center' },
  metric: { flex: 1, textAlign: 'center' },
  tickSpace: { width: 24, textAlign: 'center', fontSize: 16 },
  setRow: { minHeight: 44, paddingVertical: 6, backgroundColor: 'rgba(180,242,46,0.10)', borderRadius: 8 },
  draftRow: { minHeight: 48, paddingVertical: 4, backgroundColor: '#101012', borderRadius: 8 },
  empty: { paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line },
  numberInput: { textAlign: 'center', borderRadius: 6, fontVariant: ['tabular-nums'], minWidth: 0, minHeight: 38, color: colors.text, backgroundColor: '#242427', fontSize: 16, paddingHorizontal: 3 },
  unit: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  saveSet: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  addSet: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.8)' },
  sheet: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, gap: 18, backgroundColor: '#111113', borderWidth: 1, borderColor: '#454549', borderRadius: 28 },
  option: { borderBottomWidth: 1, borderColor: colors.line },
  dismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
