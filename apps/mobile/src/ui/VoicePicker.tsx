import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWorkout } from '../App';
import { Button, colors, s } from './components';
import { MotionPressable as Pressable } from './motion';
import { VoicePreview } from '../voice/preview';
import { RadioChoice } from './RadioChoice';
import { AssistantPicker } from './AssistantPicker';
import type { CloudVoicePreview } from './assistantVoices';
import { resolveDeviceVoiceIdentifier } from './deviceVoice';

export function VoicePicker({ compact = false, disabled = false, onPendingChange, cloudPreview }: { compact?: boolean; disabled?: boolean; onPendingChange?: (pending: boolean) => void; cloudPreview?: CloudVoicePreview }) {
  const app = useWorkout();
  const voiceGroup = useId();
  const [voices, setVoices] = useState<Speech.Voice[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assistantPending, setAssistantPending] = useState(false);
  const [error, setError] = useState('');
  const [playback] = useState(() => new VoicePreview({ stop: Speech.stop, prepare: async identifier => {
    await setAudioModeAsync({ playsInSilentMode: true });
    return resolveDeviceVoiceIdentifier(identifier, Speech.getAvailableVoicesAsync);
  },
    speak: (identifier, done, failed) => {
      const localDefault = Platform.OS === 'web' ? globalThis.speechSynthesis?.getVoices().find(voice => voice.localService && voice.lang.toLowerCase().startsWith('en'))?.voiceURI : undefined;
      if (Platform.OS === 'web' && !identifier && !localDefault) { failed(); return; }
      Speech.speak('Which exercise are you doing?', { language: 'en-US', voice: identifier ?? localDefault, onDone: done, onStopped: done, onError: failed });
    } }));
  const previewState = useSyncExternalStore(playback.subscribe, playback.getSnapshot, playback.getSnapshot);
  const playing = previewState.playing;
  const saved = app.preferences?.deviceVoiceIdentifier ?? null;
  const selected = voices.some(voice => voice.identifier === saved) ? saved : null;
  useEffect(() => {
    let mounted = true;
    const reload = () => { void Speech.getAvailableVoicesAsync().then(values => {
      if (!mounted) return;
      setVoices(values.filter(value => value.language.toLowerCase().startsWith('en') && (Platform.OS !== 'web' || (value as Speech.WebVoice).localService))
        .sort((a, b) => Number(b.quality === Speech.VoiceQuality.Enhanced) - Number(a.quality === Speech.VoiceQuality.Enhanced) || a.name.localeCompare(b.name)));
    }).catch(() => { if (mounted) setError('Could not load the voices on this device.'); }).finally(() => { if (mounted) setLoading(false); }); };
    reload();
    if (Platform.OS === 'web') globalThis.speechSynthesis?.addEventListener('voiceschanged', reload);
    return () => { mounted = false; if (Platform.OS === 'web') globalThis.speechSynthesis?.removeEventListener('voiceschanged', reload); playback.dispose(); };
  }, [playback]);
  useEffect(() => { if (disabled) playback.cancel(); }, [disabled, playback]);
  useEffect(() => { onPendingChange?.(saving || assistantPending); }, [assistantPending, onPendingChange, saving]);
  useEffect(() => () => onPendingChange?.(false), [onPendingChange]);
  function stop() { playback.cancel(); cloudPreview?.stopVoicePreview(); }
  async function choose(identifier: string | null) { setSaving(true); stop(); await app.updatePreferences({ deviceVoiceIdentifier: identifier }); setSaving(false); }
  const listed = expanded ? voices : voices.filter((voice, index) => index < 4 || voice.identifier === selected);
  const deviceContent = <View style={s.gap} accessibilityRole="radiogroup" accessibilityLabel="On-device voice">
    <Text style={s.heading} accessibilityRole="header">On-device voice</Text>
    {loading ? <Text style={s.muted}>Loading voices…</Text> : [{ identifier: null, name: 'System default', language: '' }, ...listed].map(voice => <View key={voice.identifier ?? 'system'} style={[styles.option, selected === voice.identifier && styles.selected]}>
      <RadioChoice group={voiceGroup} accessibilityLabel={voice.name} checked={selected === voice.identifier}
        tabStop={selected === voice.identifier || (voice.identifier === null && !listed.some(value => value.identifier === selected))} disabled={disabled || saving || assistantPending}
        onSelect={() => { void choose(voice.identifier); }} style={styles.select}>
        <View style={[styles.radio, selected === voice.identifier && styles.radioSelected]}><Text style={styles.tick}>{selected === voice.identifier ? '✓' : ''}</Text></View>
        <View style={{ flex: 1 }}><Text style={s.body}>{voice.name}</Text>{!!voice.language && <Text style={s.caption}>{voice.language}</Text>}</View>
      </RadioChoice>
      <Pressable accessibilityRole="button" accessibilityLabel={`${playing === (voice.identifier ?? 'system') ? 'Stop' : 'Preview'} ${voice.name}`} disabled={disabled || saving || assistantPending || !voices.length}
        onPress={() => { cloudPreview?.stopVoicePreview(); void playback.play(voice.identifier); }} style={styles.preview}><Text style={[s.body, { color: !voices.length ? colors.quiet : colors.lime }]}>{playing === (voice.identifier ?? 'system') ? 'Stop' : 'Play'}</Text></Pressable>
    </View>)}
    {!loading && !voices.length && <Text style={s.muted}>On-device voices aren’t available in this browser or device.</Text>}
    {voices.length > 4 && <Button label={expanded ? 'Show fewer voices' : 'Show all voices'} secondary onPress={() => setExpanded(!expanded)} />}
    {!loading && saved && selected === null && <Text style={s.caption}>Your selected voice isn’t available. Using System default.</Text>}
    {!!(error || previewState.error) && <Text style={s.muted} accessibilityLiveRegion="polite">{error || previewState.error}</Text>}
  </View>;
  const content = <View style={{ gap: 32 }}><AssistantPicker disabled={disabled || saving} stopDevicePreview={stop} onPendingChange={setAssistantPending} cloudPreview={cloudPreview} />{deviceContent}</View>;
  if (!compact) return content;
  return <>
    <Button label="Voice & wake phrase" secondary disabled={disabled} onPress={() => setOpen(true)} />
    <Modal visible={open} animationType="fade" transparent onRequestClose={() => { stop(); setOpen(false); }}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><View style={styles.sheet} accessibilityViewIsModal>
        <View style={s.spread}><Text style={[s.heading, { flex: 1 }]}>Voice & wake phrase</Text><Pressable accessibilityRole="button" accessibilityLabel="Close voice picker" style={styles.preview} onPress={() => { stop(); setOpen(false); }}><Text style={s.body}>Close</Text></Pressable></View>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 20 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{content}</ScrollView>
      </View></KeyboardAvoidingView>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  option: { minHeight: 76, borderRadius: 22, borderWidth: 1, borderColor: '#303033', backgroundColor: '#101012', flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  selected: { borderColor: '#718D39', backgroundColor: '#141B0A' },
  select: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 64 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: '#66666B', justifyContent: 'center', alignItems: 'center' },
  radioSelected: { backgroundColor: colors.lime, borderColor: colors.lime },
  tick: { color: '#000000', fontWeight: '600' },
  preview: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  backdrop: { flex: 1, backgroundColor: '#000000B0', justifyContent: 'center', padding: 20 },
  sheet: { maxHeight: '85%', flexShrink: 1, width: '100%', maxWidth: 480, alignSelf: 'center', borderRadius: 28, borderWidth: 1, borderColor: '#454549', backgroundColor: '#101012', padding: 20, gap: 16 },
});
