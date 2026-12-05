import {
  defaultExerciseCatalogue, defaultRestSeconds, editablePlan, failureSafety, routinePreset,
  routineSplits, routineStyles, routineTarget, type Exercise, type PlanExercise, type RoutineSplit, type RoutineStyle, type WorkoutPlan,
} from '@spotr/domain';
import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, s } from './components';

type ExerciseDraft = PlanExercise & { key: number; setText: string; repText: string; restText: string };
type DayDraft = { key: number; name: string; routineId?: string; exercises: ExerciseDraft[] };
type Editor = { name: string; days: DayDraft[]; id?: string; version?: string };

const targetLabel = ({ reps, maxReps, failure }: PlanExercise) => failure ? 'Failure' : maxReps ? `${reps}–${maxReps}` : String(reps ?? '');

export function RoutineEditor() {
  const app = useWorkout();
  const [draft, setDraft] = useState<Editor | null>(null);
  const [showPresets, setShowPresets] = useState(false);
  const [split, setSplit] = useState<RoutineSplit>('Full body');
  const [style, setStyle] = useState<RoutineStyle>('Rep range');
  const [picker, setPicker] = useState<{ day: number; replace?: number } | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const nextKey = () => ++sequence.current;
  const draftExercise = (item: PlanExercise): ExerciseDraft => ({
    ...item, key: nextKey(), setText: String(item.sets), repText: targetLabel(item), restText: String(item.restSeconds ?? ''),
  });
  const begin = (plan: WorkoutPlan, id?: string, version?: string) => {
    setDraft({ name: plan.name, id, version, days: plan.days.map(day => ({
      ...day, key: nextKey(), exercises: day.exercises.map(draftExercise),
    })) });
    setStatus('');
    setPicker(null);
    setShowPresets(false);
  };
  const changeDay = (key: number, update: (day: DayDraft) => DayDraft) => {
    setDraft(previous => previous && { ...previous, days: previous.days.map(day => day.key === key ? update(day) : day) });
  };
  const changeExercise = (day: number, key: number, update: Partial<ExerciseDraft>) =>
    changeDay(day, value => ({ ...value, exercises: value.exercises.map(item => item.key === key ? { ...item, ...update } : item) }));
  const move = <T,>(items: T[], index: number, offset: number) => {
    const updated = [...items];
    [updated[index], updated[index + offset]] = [updated[index + offset], updated[index]];
    return updated;
  };
  async function save(build: () => WorkoutPlan, id?: string, version?: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setStatus('');
    try {
      setStatus(await app.saveRoutine(build(), id, version));
      setDraft(null);
      setPicker(null);
      setShowPresets(false);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not save routine.'); }
    finally { inFlight.current = false; setSaving(false); }
  }
  const build = (editor: Editor): WorkoutPlan => ({
    name: editor.name.trim(),
    days: editor.days.map(day => ({ name: day.name.trim(), routineId: day.routineId,
      exercises: day.exercises.map(({ exercise, setText, repText, restText }) => {
        const target = routineTarget(repText);
        if (!target) throw new Error(`Enter reps, a range, or “failure” for ${exercise.name}.`);
        if (!/^\d+$/.test(setText.trim())) throw new Error(`Enter a whole number of sets for ${exercise.name}.`);
        if (restText.trim() && !/^\d+$/.test(restText.trim())) throw new Error(`Enter rest in whole seconds for ${exercise.name}.`);
        return { exercise, sets: Number(setText), ...target, restSeconds: restText.trim() ? Number(restText) : undefined };
      }),
    })),
  });
  const openPicker = (day: number, replace?: number) => {
    setPicker({ day, replace });
    setQuery('');
  };
  const pick = (exercise: Exercise) => {
    if (!picker) return;
    const entry = draftExercise({ exercise, sets: 3, reps: 8, maxReps: 12, restSeconds: defaultRestSeconds });
    if (picker.replace !== undefined) changeExercise(picker.day, picker.replace, { exercise });
    else changeDay(picker.day, day => ({ ...day, exercises: [...day.exercises, entry] }));
    setPicker(null);
  };
  const input = (label: string, value: string, onChangeText: (text: string) => void, numeric = false) =>
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={s.caption}>{label}</Text>
      <TextInput style={s.input} value={value} onChangeText={onChangeText} accessibilityLabel={label}
        editable={!saving} keyboardType={numeric ? 'number-pad' : 'default'} />
    </View>;
  const disabled = saving || app.disabled;
  const action = (label: string, onPress: () => void, blocked = false) =>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || blocked }} disabled={disabled || blocked}
      onPress={onPress} style={[{ minHeight: 44, justifyContent: 'center' }, (disabled || blocked) && s.disabled]}>
      <Text style={s.muted}>{label}</Text>
    </Pressable>;
  const preset = showPresets ? routinePreset(split, style) : null;

  return <View style={s.gap}>
    <Text style={s.heading} accessibilityRole="header">Your routines</Text>
    {!draft && <>
      {app.plans.map(plan => <Button secondary key={plan.id} disabled={disabled} label={`Edit ${plan.name}`}
        onPress={() => begin(editablePlan(plan, defaultExerciseCatalogue), plan.id, plan.days.map(day => day.at_event_id).join(','))} />)}
      <Button label="Create routine" disabled={disabled} onPress={() => begin({ name: '', days: [{ name: 'Day 1', exercises: [] }] })} />
      <Button secondary label={showPresets ? 'Close suggestions' : 'Suggest a workout'} disabled={disabled}
        onPress={() => { setStatus(''); setShowPresets(value => !value); }} />
    </>}
    {preset && <View style={s.card}>
      <Text style={s.heading}>Suggested workout</Text>
      {routineSplits.map(option => <Button key={option} secondary={option !== split} label={option} disabled={disabled} onPress={() => setSplit(option)} />)}
      {routineStyles.map(option => <Button key={option} secondary={option !== style} label={option === 'Failure' ? '2 sets to failure' : '3 sets of 8–12 reps'}
        disabled={disabled} onPress={() => setStyle(option)} />)}
      {style === 'Failure' && <Text style={s.caption}>{failureSafety}</Text>}
      <Text style={s.caption}>{defaultRestSeconds} seconds of rest between sets</Text>
      {preset.days.map(day => <View key={day.name} style={{ gap: 4 }}>
        <Text style={s.body}>{day.name}</Text>
        {day.exercises.map(({ exercise }) => <Text key={exercise.id} style={s.muted}>{exercise.name}</Text>)}
      </View>)}
      <Button label="Save suggested routine" disabled={disabled} onPress={() => { void save(() => preset); }} />
      <Button secondary label="Customize suggestion" disabled={disabled} onPress={() => begin(preset)} />
    </View>}
    {draft && <>
      {input('Routine name', draft.name, name => setDraft({ ...draft, name }))}
      {draft.days.map((day, dayIndex) => <View key={day.key} style={s.card}>
        {input('Day name', day.name, name => changeDay(day.key, value => ({ ...value, name })))}
        <View style={s.spread}>
          {action('Move day up', () => setDraft({ ...draft, days: move(draft.days, dayIndex, -1) }), dayIndex < 1)}
          {action('Remove day', () => {
            setDraft({ ...draft, days: draft.days.filter(item => item.key !== day.key) });
            if (picker?.day === day.key) setPicker(null);
          }, draft.days.length < 2)}
        </View>
        {day.exercises.map((item, index) => <View key={item.key} style={s.gap}>
          <View style={s.divider} />
          <Text style={s.body}>{item.exercise.name}</Text>
          <View style={s.row}>
            {input('Sets', item.setText, setText => changeExercise(day.key, item.key, { setText }), true)}
            {input('Reps or range', item.repText, repText => changeExercise(day.key, item.key, { repText }))}
          </View>
          {input('Rest (seconds, optional)', item.restText, restText => changeExercise(day.key, item.key, { restText }), true)}
          <View style={s.spread}>
            {action('Move up', () => changeDay(day.key, value => ({ ...value, exercises: move(value.exercises, index, -1) })), index < 1)}
            {action('Swap', () => openPicker(day.key, item.key))}
            {action('Remove', () => {
              changeDay(day.key, value => ({ ...value, exercises: value.exercises.filter(entry => entry.key !== item.key) }));
              if (picker?.replace === item.key) setPicker(null);
            })}
          </View>
        </View>)}
        <Button secondary label="Add exercise" disabled={disabled} onPress={() => openPicker(day.key)} />
        {picker?.day === day.key && <View style={s.gap}>
          <Text style={s.body}>{picker.replace === undefined ? 'Add exercise' : 'Choose replacement'}</Text>
          <TextInput style={s.input} value={query} onChangeText={setQuery} accessibilityLabel="Search exercises"
            placeholder="Search exercises" placeholderTextColor={colors.quiet} autoCorrect={false} />
          {defaultExerciseCatalogue.filter(exercise => exercise.repBased !== false &&
            !day.exercises.some(item => item.key !== picker.replace && item.exercise.id === exercise.id) &&
            [exercise.name, ...exercise.aliases].some(name => name.toLowerCase().includes(query.trim().toLowerCase())))
            .slice(0, 6).map(exercise => <Button key={exercise.id} secondary label={exercise.name} disabled={disabled}
              onPress={() => pick(exercise)} />)}
          <Button secondary label="Cancel exercise selection" onPress={() => setPicker(null)} />
        </View>}
      </View>)}
      <Button secondary label="Add day" disabled={disabled || draft.days.length >= 7} onPress={() => setDraft({
        ...draft, days: [...draft.days, { key: nextKey(), name: `Day ${draft.days.length + 1}`, exercises: [] }],
      })} />
      <Button label={saving ? 'Saving…' : 'Save routine'} disabled={disabled} onPress={() => { void save(() => build(draft), draft.id, draft.version); }} />
      <Button secondary label="Cancel editing" disabled={saving} onPress={() => { setDraft(null); setPicker(null); setStatus(''); }} />
    </>}
    {!!status && <Text style={s.muted} accessibilityLiveRegion="polite">{status}</Text>}
  </View>;
}
