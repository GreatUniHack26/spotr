import { defaultExerciseCatalogue, plannedReps, type Exercise, type Projection, type SetRecord } from '@spotr/domain';
import { exerciseNameKey, exerciseNameMatches, searchExercises } from '@spotr/domain/exerciseLookup';
import type { CustomEquipment } from '@spotr/domain/loadGuidance';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useWorkout } from '../App';
import { openStore } from '../data';
import { Button, colors, s } from './components';
import { activeExerciseTarget, displayMetricsFor, exerciseSetRows, historicalTargetWeight, weightText, type WeightUnit } from '../workoutPresentation';
import { surfaces } from './surfaces';
import { MotionEntry, MotionPressable as Pressable } from './motion';
import { createSetDraft, presentSetDraft, setDraftMetrics } from './setDraft';
import { EquipmentOptions, ExerciseLabel } from './ExerciseLabel';
import { ControlIcon } from './ControlIcon';
import { ExerciseRestPicker } from './ExerciseRestPicker';

/** Always derives the current exercise from the event projection, including voice switches. */
export function CurrentExercise({ compact = false }: { compact?: boolean }) {
  const app = useWorkout();
  const { state, workingWeight, activeTarget, events } = app;
  const block = state?.activeBlock;
  const unit = app.preferences?.weightUnit ?? 'kg';
  const target = useMemo(() => block && state ? activeExerciseTarget(state, block.id, activeTarget, workingWeight,
    () => historicalTargetWeight(block.exercise_id, events, state.streamId, unit)) : undefined,
  [activeTarget, block, events, state, unit, workingWeight]);
  if (!block || !state || !target) return null;
  const { text, weight } = target;
  return <View style={styles.exercise} accessibilityLiveRegion="polite">
    <View style={{ gap: 4 }}>
      <ExerciseLabel key={block.exercise_id} id={block.exercise_id} name={block.exercise_name} labelStyle={[s.heading, s.accent]}
        weight={weight && { ...weight, value: Number(weight.value.toFixed(2)) }} editable={!compact} />
      {!!text && <Text style={s.caption}>{text}</Text>}
      {!compact && <ExerciseRestPicker key={block.id} exerciseName={block.exercise_name} restSeconds={block.restSeconds}
        disabled={app.disabled} onChange={seconds => { void app.setExerciseRest(block.id, seconds); }} />}
    </View>
    <SetTable state={state} exerciseId={block.exercise_id} unit={unit} compact={compact} />
    {!compact && <QuickSet key={block.id} />}
  </View>;
}

export function SetTable({ state, exerciseId, unit, compact = false }: { state: Projection; exerciseId: string; unit: WeightUnit; compact?: boolean }) {
  const { fontScale, width } = useWindowDimensions();
  const stacked = fontScale > 1.2 || width < 360;
  const all = exerciseSetRows(state, exerciseId);
  const visible = compact ? all.slice(-2) : all;
  return <View style={styles.table}>
    {!compact && !stacked && <View style={styles.columns}><Text style={[s.caption, styles.setNumber]}>Set</Text><Text style={[s.caption, styles.previous]}>Previous</Text>
      <Text style={[s.caption, styles.metric]}>Weight ({unit})</Text><Text style={[s.caption, styles.metric]}>Reps</Text><Text style={styles.tickSpace} /></View>}
    {visible.map(({ record, previous }, index) => <SetLine key={`${record.id}-${JSON.stringify(record.actual)}-${record.review_state}`}
      record={record} number={all.length - visible.length + index + 1} compact={compact} stacked={stacked} unit={unit} previous={previous} />)}
  </View>;
}

function SetLine({ record, number, previous, compact, stacked, unit }: { record: SetRecord; number: number; previous?: SetRecord; compact: boolean; stacked: boolean; unit: WeightUnit }) {
  const { reps, weight } = displayMetricsFor(record, unit);
  const planned = record.status === 'planned';
  const prior = previous?.status === 'completed' ? displayMetricsFor(previous, unit) : null;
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
  if (stacked) return <Animated.View style={[styles.setRow, styles.stackedRow, planned && styles.plannedRow, { opacity: entry }]}>
    <Text style={[s.body, s.numbers]}>Set {number}</Text>
    <View style={styles.stackedField}><Text style={s.caption}>Weight</Text><Text style={[s.body, s.numbers]}>{weight ? `${weightText(weight.value)} ${unit}` : '—'}</Text></View>
    <View style={styles.stackedField}><Text style={s.caption}>Reps</Text><Text style={[s.body, s.numbers]}>{planned ? plannedReps(record) : reps ?? '—'}</Text></View>
    {!compact && <View style={styles.stackedField}><Text style={s.caption}>Previous</Text><Text style={[s.caption, s.numbers]}>{prior ? `${prior.weight ? `${weightText(prior.weight.value)} ${unit}` : '—'} × ${prior.reps ?? '—'}` : 'None yet'}</Text></View>}
    <Text style={[s.caption, !planned && s.accent]}>{planned ? 'Planned set' : record.review_state === 'check_me' ? 'Check this set' : 'Saved'}</Text>
  </Animated.View>;
  return <Animated.View style={[styles.columns, styles.setRow, planned && styles.plannedRow, { opacity: entry, transform: [{ translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
    { scale: entry.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.97, 1.01, 1], extrapolate: 'clamp' }) }] }]}>
    <Text style={[s.muted, s.numbers, styles.setNumber]}>{number}</Text>
    {!compact && <Text style={[s.caption, s.numbers, styles.previous]}>{prior ? `${prior.weight ? `${weightText(prior.weight.value)} ${unit}` : '—'} × ${prior.reps ?? '—'}` : '—'}</Text>}
    <Text accessibilityLabel={weight ? `${weightText(weight.value)} ${unit}` : undefined} style={[s.body, s.numbers, styles.metric]}>{weight ? weightText(weight.value) : '—'}</Text>
    <Text style={[s.body, s.numbers, styles.metric]}>{planned ? plannedReps(record) : reps ?? '—'}</Text>
    <View accessible accessibilityRole="image" accessibilityLabel={planned ? 'Planned set' : record.review_state === 'check_me' ? 'Check this set' : 'Saved'} style={[styles.status, record.review_state === 'check_me' && styles.reviewStatus, planned && styles.plannedStatus]}>
      {planned ? <View style={styles.plannedRing} /> : record.review_state === 'check_me' ? <><View style={styles.warningStroke} /><View style={styles.warningDot} /></> : <View style={styles.checkStroke} />}
    </View>
  </Animated.View>;
}

function QuickSet() {
  const app = useWorkout();
  const { fontScale, width } = useWindowDimensions();
  const stacked = fontScale > 1.2 || width < 360;
  const [open, setOpen] = useState(false);
  const unit = app.preferences?.weightUnit ?? 'kg';
  const [draft, setDraft] = useState(() => createSetDraft(undefined, unit, app.workingWeight ?? undefined));
  const shown = presentSetDraft(draft, unit, app.workingWeight);
  const metrics = setDraftMetrics(shown);
  const valid = metrics !== null;
  async function save() {
    if (metrics && await app.submitIntent({ kind: 'log', metrics })) { setDraft(createSetDraft(undefined, unit)); setOpen(false); }
  }
  const weightInput = <TextInput value={shown.weight} onChangeText={weight => setDraft({ ...shown, weight, sourceWeight: null, followWorkingWeight: false })} accessibilityLabel="Set weight" keyboardType="decimal-pad" placeholder={unit} placeholderTextColor={colors.quiet} style={[styles.metric, styles.numberInput, stacked && styles.stackedInput]} editable={!app.disabled} />;
  const repsInput = <TextInput value={shown.reps} onChangeText={reps => setDraft({ ...shown, reps })} accessibilityLabel="Set reps" keyboardType="number-pad" placeholder="Reps" placeholderTextColor={colors.quiet} style={[styles.metric, styles.numberInput, stacked && styles.stackedInput]} editable={!app.disabled} />;
  return <View style={{ gap: 8 }}>
    {open && <MotionEntry><View style={[styles.columns, styles.draftRow, stacked && styles.stackedRow]}>
      {stacked ? <Text style={s.body}>New set</Text> : <><Text style={[s.body, styles.setNumber]}>+</Text><Text style={[s.caption, styles.previous]}>New</Text></>}
      {stacked ? <View style={styles.stackedField}><Text style={s.caption}>Weight ({unit})</Text>{weightInput}</View> : weightInput}
      {stacked ? <View style={styles.stackedField}><Text style={s.caption}>Reps</Text>{repsInput}</View> : repsInput}
      <Pressable haptic={false} accessibilityRole="button" accessibilityLabel="Save set" accessibilityState={{ disabled: app.disabled || !valid }} disabled={app.disabled || !valid} onPress={save} style={[stacked ? s.button : styles.tickSpace, styles.saveSet, (!valid || app.disabled) && { opacity: 0.35 }]}><Text style={stacked ? s.buttonText : s.accent}>{stacked ? 'Save set' : '✓'}</Text></Pressable>
    </View></MotionEntry>}
    <Button secondary label={open ? 'Cancel new set' : '+ Add set'} disabled={app.disabled} onPress={() => {
      if (open) { setOpen(false); return; }
      const rows = app.state?.activeBlock ? exerciseSetRows(app.state, app.state.activeBlock.exercise_id) : [];
      const last = rows.filter(row => row.record.status === 'completed').at(-1) ?? rows.find(row => row.record.status === 'planned');
      setDraft(createSetDraft(last?.record, unit, app.workingWeight ?? undefined)); setOpen(true);
    }} />
    <Pressable accessibilityRole="button" accessibilityLabel={`Weight unit ${unit}. Switch unit`} disabled={app.disabled} onPress={() => { void app.updatePreferences({ weightUnit: unit === 'kg' ? 'lb' : 'kg' }); }} style={styles.unit}><Text style={s.caption}>{unit} ⇅</Text></Pressable>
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
      <SafeAreaProvider>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalViewport}>
      <SafeAreaView style={styles.backdrop}><View accessibilityViewIsModal style={styles.sheet}>
        <View style={s.spread}><Text accessibilityRole="header" accessibilityLabel={creating ? 'Create exercise' : 'Exercise library'} style={[s.body, styles.pickerTitle]}>{creating ? 'Create' : 'Library'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close exercise picker" onPress={() => setOpen(false)} style={styles.dismiss}><ControlIcon name="close" /></Pressable></View>
        {creating ? <ScrollView style={styles.pickerContent} contentContainerStyle={styles.createForm} keyboardShouldPersistTaps="handled">
          <Text style={s.body}>{name}</Text>
          <View style={{ gap: 8 }}>
            <Text style={s.caption}>Equipment</Text>
            <EquipmentOptions value={equipment} onChange={setEquipment} disabled={saving} />
          </View>
          <Button label="Create exercise" onPress={() => { void create(); }} disabled={disabled} />
          <Button label="Back to search" secondary disabled={saving} onPress={() => setCreating(false)} />
          {!!error && <Text style={s.caption} accessibilityLiveRegion="polite">{error}</Text>}
        </ScrollView> :
          <FlatList data={results} keyExtractor={exercise => exercise.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" style={styles.pickerContent}
            ListHeaderComponent={<TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search exercises" placeholder="Search"
              placeholderTextColor={colors.quiet} style={[s.input, styles.pickerSearch]} autoCorrect={false} maxLength={100}
              returnKeyType="search" submitBehavior="blurAndSubmit" />}
            ListHeaderComponentStyle={styles.searchHeader}
            renderItem={({ item: exercise }) => <View style={styles.option}><ExerciseLabel id={exercise.id} name={exercise.name}
              disabled={disabled} onSelect={() => { void select(exercise); }} /></View>}
            ListEmptyComponent={<Text style={s.muted}>No matching exercises.</Text>}
            ListFooterComponent={canCreate || !!error ? <View style={styles.createAction}>
              {!!error && <Text style={s.caption} accessibilityLiveRegion="polite">{error}</Text>}
              {canCreate && <Button label="Create new exercise" disabled={disabled} secondary onPress={() => setCreating(true)} />}
            </View> : undefined} />}
      </View></SafeAreaView>
      </KeyboardAvoidingView>
      </SafeAreaProvider>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  exercise: { gap: 18 },
  columns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stackedRow: { flexDirection: 'column', alignItems: 'stretch', padding: 14, gap: 16 },
  stackedField: { gap: 4, minWidth: 0 },
  stackedInput: { flex: 0, minHeight: 54, padding: 12, textAlign: 'left' },
  setNumber: { width: 28, textAlign: 'center' },
  previous: { width: 60, textAlign: 'center' },
  metric: { flex: 1, textAlign: 'center' },
  tickSpace: { width: 24, textAlign: 'center', fontSize: 16 },
  table: { ...surfaces.inset, gap: 6, padding: 5, borderRadius: 18 },
  setRow: { minHeight: 52, paddingVertical: 8, paddingHorizontal: 4, backgroundColor: '#1B2515', borderRadius: 12,
    borderWidth: 1, borderColor: '#344426', borderTopColor: '#465A32', boxShadow: '0 2px 4px rgba(0,0,0,0.3)' },
  status: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#B4F22E', alignItems: 'center', justifyContent: 'center' },
  plannedRow: { backgroundColor: '#1A1D22', borderColor: '#353A43', borderTopColor: '#454B57' },
  plannedStatus: { backgroundColor: 'transparent' },
  plannedRing: { width: 13, height: 13, borderRadius: 7, borderWidth: 1.5, borderColor: colors.muted },
  reviewStatus: { backgroundColor: '#F7BC73', gap: 2 },
  checkStroke: { width: 10, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: '#152100', transform: [{ rotate: '-45deg' }, { translateY: -1 }] },
  warningStroke: { width: 2, height: 7, borderRadius: 1, backgroundColor: '#382209' },
  warningDot: { width: 2, height: 2, borderRadius: 1, backgroundColor: '#382209' },
  draftRow: { minHeight: 48, paddingVertical: 4, backgroundColor: '#101012', borderRadius: 8 },
  empty: { paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line },
  numberInput: { textAlign: 'center', borderRadius: 6, fontVariant: ['tabular-nums'], minWidth: 0, minHeight: 48, color: colors.text, backgroundColor: '#242427', fontSize: 16, paddingHorizontal: 3 },
  unit: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  saveSet: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  addSet: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  modalViewport: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)' },
  backdrop: { flex: 1, padding: 12 },
  sheet: { flex: 1, minHeight: 0, width: '100%', maxWidth: 480, alignSelf: 'center', padding: 16, gap: 12, backgroundColor: '#111113', borderWidth: 1, borderColor: '#454549', borderRadius: 24 },
  pickerTitle: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  pickerContent: { flex: 1, minHeight: 0 },
  pickerSearch: { paddingVertical: 10 },
  searchHeader: { paddingBottom: 12 },
  createForm: { gap: 12, paddingBottom: 12 },
  createAction: { paddingVertical: 12, gap: 12 },
  option: { borderBottomWidth: 1, borderColor: colors.line },
  dismiss: { width: 48, height: 48, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
});
