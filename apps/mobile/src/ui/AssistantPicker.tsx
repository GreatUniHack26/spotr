import { cloudVoices, defaultCloudVoiceId, personas, type CloudVoiceId, type CloudVoicePreview, type Persona } from './assistantVoices';
import { useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useWorkout } from '../App';
import { normalizeWakePhrase } from '../voice/wake';
import { Button, colors, s } from './components';
import { MotionPressable as Pressable } from './motion';
import { RadioChoice } from './RadioChoice';

/** Shared by onboarding and Settings; choosing a persona never adds a second wake phrase. */
export function AssistantPicker({ disabled, stopDevicePreview, onPendingChange, cloudPreview }: { disabled: boolean; stopDevicePreview: () => void; onPendingChange: (pending: boolean) => void; cloudPreview?: CloudVoicePreview }) {
  const app = useWorkout();
  const personaGroup = useId();
  const cloudGroup = useId();
  const [custom, setCustom] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(app.wakePhrase);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState<CloudVoiceId | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const stopRef = useRef(stopDevicePreview);
  useEffect(() => { stopRef.current = stopDevicePreview; }, [stopDevicePreview]);
  useEffect(() => () => { generation.current++; stopRef.current(); }, []);
  useEffect(() => { if (!editing) setDraft(app.wakePhrase); }, [app.wakePhrase, editing]);
  const matched = personas.find(persona => persona.wakePhrase === app.wakePhrase);
  const selectedPersona = custom ? undefined : matched;
  const customSelected = !selectedPersona;
  const normalized = normalizeWakePhrase(draft);
  const valid = /[\p{L}\p{N}]/u.test(draft) && draft.length <= 60;
  const dirty = customSelected && editing && (!valid || normalized !== app.wakePhrase);
  useEffect(() => { onPendingChange(saving || dirty); }, [dirty, onPendingChange, saving]);
  const locked = disabled || saving;
  const voiceId = app.preferences?.cloudVoiceId ?? defaultCloudVoiceId;

  function stop() {
    generation.current++;
    setPreviewing(null);
    stopRef.current();
  }
  useEffect(() => { if (disabled) { generation.current++; setPreviewing(null); stopRef.current(); } }, [disabled]);

  async function choosePersona(persona: Persona) {
    if (disabled || busy.current) return;
    busy.current = true; setSaving(true); setError(''); stop();
    try {
      if (!await app.updatePreferences({ cloudVoiceId: persona.cloudVoiceId === defaultCloudVoiceId ? null : persona.cloudVoiceId })) return;
      if (!await app.saveWake(persona.wakePhrase)) { setError('Could not save the wake phrase. Try again.'); return; }
      setCustom(false); setEditing(false); setDraft(persona.wakePhrase);
    } finally { busy.current = false; setSaving(false); }
  }
  async function saveCustom() {
    if (disabled || busy.current || !valid) return;
    busy.current = true; setSaving(true); setError(''); stop();
    try {
      if (await app.saveWake(draft)) { setDraft(normalized); setEditing(false); }
      else setError('Could not save the wake phrase. Try again.');
    } finally { busy.current = false; setSaving(false); }
  }
  async function chooseVoice(id: CloudVoiceId) {
    if (disabled || busy.current) return;
    busy.current = true; setSaving(true); setError(''); stop();
    try { await app.updatePreferences({ cloudVoiceId: id === defaultCloudVoiceId ? null : id }); }
    finally { busy.current = false; setSaving(false); }
  }
  async function preview(id: CloudVoiceId) {
    if (!cloudPreview) return;
    if (previewing === id) { stop(); return; }
    stop(); setError('');
    const request = generation.current;
    setPreviewing(id);
    try { await cloudPreview.previewCloudVoice(id); }
    catch (issue) { if (generation.current === request) setError(issue instanceof Error ? issue.message : 'Could not preview this voice.'); }
    finally { if (generation.current === request) setPreviewing(null); }
  }

  return <View style={styles.sections}>
    <View style={s.gap}>
      <Text style={s.heading} accessibilityRole="header">Persona</Text>
      <Text style={s.caption}>Choosing a persona sets its wake phrase and ElevenLabs voice.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Persona" style={styles.choices}>
        {personas.map(persona => <RadioChoice key={persona.id} group={personaGroup} checked={selectedPersona?.id === persona.id} tabStop={selectedPersona?.id === persona.id} disabled={locked}
          accessibilityLabel={`${persona.name}, wake phrase ${persona.wakePhrase}`} onSelect={() => { void choosePersona(persona); }} style={[styles.choice, selectedPersona?.id === persona.id && styles.selected]}>
          <View style={[styles.radio, selectedPersona?.id === persona.id && styles.checked]}><Text style={styles.tick}>{selectedPersona?.id === persona.id ? '✓' : ''}</Text></View>
          <View style={styles.label}><Text style={s.body}>{persona.name}</Text><Text style={s.caption}>{persona.wakePhrase}</Text></View>
        </RadioChoice>)}
        <RadioChoice group={personaGroup} checked={customSelected} tabStop={customSelected} disabled={locked} accessibilityLabel="Custom wake phrase"
          onSelect={() => { stop(); setCustom(true); setEditing(true); setDraft(app.wakePhrase); setError(''); }} style={[styles.choice, customSelected && styles.selected]}>
          <View style={[styles.radio, customSelected && styles.checked]}><Text style={styles.tick}>{customSelected ? '✓' : ''}</Text></View><Text style={[s.body, styles.label]}>Custom wake phrase</Text>
        </RadioChoice>
      </View>
      {customSelected && <View style={s.gap}>
        <TextInput accessibilityLabel="Custom wake phrase" value={draft} onChangeText={value => { setDraft(value); setEditing(true); setError(''); }} editable={!locked}
          maxLength={60} autoCorrect={false} autoCapitalize="none" returnKeyType="done" onSubmitEditing={() => { void saveCustom(); }} style={s.input} />
        <Button secondary label={saving ? 'Saving…' : 'Save phrase'} disabled={locked || !valid || !dirty} onPress={() => { void saveCustom(); }} />
        {!valid && <Text style={s.caption} accessibilityLiveRegion="polite">Enter a wake phrase.</Text>}
      </View>}
      <Text style={s.caption}>Active wake phrase: “{app.wakePhrase}”</Text>
    </View>
    <View style={s.gap}>
      <Text style={s.heading} accessibilityRole="header">ElevenLabs voice</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="ElevenLabs voice" style={styles.choices}>
        {cloudVoices.map(voice => <View key={voice.id} style={[styles.cloudRow, voiceId === voice.id && styles.selected]}>
          <RadioChoice group={cloudGroup} checked={voiceId === voice.id} tabStop={voiceId === voice.id} disabled={locked} accessibilityLabel={voice.name}
            onSelect={() => { void chooseVoice(voice.id); }} style={styles.cloudSelect}>
            <View style={[styles.radio, voiceId === voice.id && styles.checked]}><Text style={styles.tick}>{voiceId === voice.id ? '✓' : ''}</Text></View>
            <View style={styles.label}><Text style={s.body}>{voice.name}</Text><Text style={s.caption}>{voice.description}</Text></View>
          </RadioChoice>
          <Pressable accessibilityRole="button" accessibilityLabel={`${previewing === voice.id ? 'Stop' : 'Preview'} ${voice.name}`} disabled={locked || !cloudPreview}
            onPress={() => { void preview(voice.id); }} style={[styles.preview, !cloudPreview && { opacity: 0.35 }]}><Text style={[s.body, s.accent]}>{previewing === voice.id ? 'Stop' : 'Play'}</Text></Pressable>
        </View>)}
      </View>
      {!cloudPreview && <Text style={s.caption}>Voice choice is saved on this device. Cloud playback isn’t connected yet.</Text>}
    </View>
    {!!(error || app.preferenceError) && <Text style={s.muted} accessibilityLiveRegion="polite">{error || app.preferenceError}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  sections: { gap: 32 }, choices: { gap: 8 }, label: { flex: 1, minWidth: 0 },
  choice: { minHeight: 68, borderRadius: 22, borderWidth: 1, borderColor: '#303033', backgroundColor: '#101012', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  selected: { borderColor: '#718D39', backgroundColor: '#141B0A' },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: '#66666B', justifyContent: 'center', alignItems: 'center' },
  checked: { backgroundColor: colors.lime, borderColor: colors.lime }, tick: { color: '#000000', fontWeight: '600' },
  cloudRow: { minHeight: 76, borderRadius: 22, borderWidth: 1, borderColor: '#303033', backgroundColor: '#101012', flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  cloudSelect: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 64 },
  preview: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
});
