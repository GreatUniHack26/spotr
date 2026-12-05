import type { Weight } from '@spotr/domain';
import type { EquipmentPreference } from '@spotr/domain/equipmentPreference';
import { exerciseEquipment } from '@spotr/domain/exerciseEquipment';
import { exerciseImage } from '@spotr/domain/exerciseImages';
import { customEquipmentOptions, loadGuidance, type CustomEquipment } from '@spotr/domain/loadGuidance';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View, type StyleProp, type TextStyle } from 'react-native';
import { openStore } from '../data';
import { Button, colors, s } from './components';
import { ExerciseMuscleMap } from './ExerciseMuscleMap';

export function ExerciseLabel({ id, name, labelStyle, onSelect, disabled, weight, editable = false }: {
  id: string; name: string; labelStyle?: StyleProp<TextStyle>; onSelect?: () => void; disabled?: boolean; weight?: Weight; editable?: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.2;
  const image = exerciseImage(id);
  const [failedUrl, setFailedUrl] = useState<string>();
  const [creditId, setCreditId] = useState<string>();
  const [saved, setSaved] = useState<{ id: string; equipment: readonly string[]; preference: EquipmentPreference | null }>();
  const [draft, setDraft] = useState<{ choice: CustomEquipment; bar: string; unit: Weight['unit'] }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const bundledEquipment = exerciseEquipment[id];
  const needsEquipment = !!weight || editable;
  useEffect(() => {
    if (!needsEquipment) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void openStore().then(store => {
      if (!active) return;
      function refresh() {
        void Promise.all([store.getEquipmentPreference(id), bundledEquipment ?? store.getCustomExerciseEquipment(id)])
          .then(([preference, equipment]) => { if (active) setSaved({ id, equipment, preference }); }, () => {});
      }
      unsubscribe = store.subscribeToEquipmentPreferences(changed => { if (id === changed) refresh(); });
      refresh();
    }, () => {});
    return () => { active = false; unsubscribe?.(); };
  }, [id, needsEquipment, bundledEquipment]);
  const equipment = (saved?.id === id ? saved.equipment : undefined) ?? bundledEquipment ?? [];
  const preference = saved?.id === id ? saved.preference : null;
  const guidance = weight && loadGuidance(equipment, weight.value, weight.unit, preference, name);
  const selectedName = customEquipmentOptions.find(([option]) => option === (preference?.equipment ?? equipment[0]))?.[1] ?? 'Unknown';
  async function saveEquipment() {
    if (!draft || saving) return;
    const value = Number(draft.bar.trim().replace(',', '.'));
    if (draft.choice === 'smith_machine' && draft.bar.trim() && (!Number.isFinite(value) || value < 0 || value > 100)) {
      setError('Enter a bar weight between 0 and 100.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const store = await openStore();
      await store.setEquipmentPreference(id, draft.choice === 'unknown' ? null : {
        equipment: draft.choice,
        ...(draft.choice === 'smith_machine' && draft.bar.trim() && { smithBarWeight: { value, unit: draft.unit } }),
      });
      setDraft(undefined);
    } catch {
      setError('Could not save equipment. Try again.');
    } finally { setSaving(false); }
  }
  const showCredit = Boolean(image && creditId === id);
  const url = image?.poses[0]?.url;
  const lightArt = image?.source === 'Everkinetic' || image?.source === 'Spotr (AI-generated)';
  const label = <View style={[styles.label, stacked && !onSelect && styles.naturalSize]}>
    <Text style={[s.body, labelStyle]}>{name}</Text>
    {guidance && <Text style={s.caption}>{guidance.text}</Text>}
  </View>;
  const artwork = <View style={styles.artwork}>
      {!!url && <Pressable accessibilityRole="button" accessibilityLabel={`Illustration and credits for ${name}`}
        style={[styles.thumbnail, url !== failedUrl && lightArt && styles.lightArt]}
        accessibilityState={{ expanded: showCredit }} onPress={() => setCreditId(showCredit ? undefined : id)}>
        {url === failedUrl ? <Text style={s.caption}>Credits</Text> :
          <Image source={url} recyclingKey={url} cachePolicy="disk" contentFit="contain"
            style={styles.image} onError={() => setFailedUrl(url)} />}
      </Pressable>}
      <ExerciseMuscleMap id={id} />
    </View>;
  const selection = onSelect ? <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={disabled}
    onPress={onSelect} style={[styles.select, stacked && styles.naturalSize]}>{label}<Text style={s.muted}>+</Text></Pressable> : label;
  return <View>
    <View style={[styles.row, stacked && styles.stackedRow]}>
      {stacked ? <>{selection}{artwork}</> : <>{artwork}{selection}</>}
    </View>
    {showCredit && image && <View key={`credits-${width}-${fontScale}`} style={styles.credit}>
      <View style={[styles.poses, stacked && styles.stackedRow]}>
        {image.poses.map((pose, index) => <View key={pose.url} style={[styles.pose, stacked && styles.naturalSize]}>
          {pose.url !== failedUrl && <Image source={pose.url} recyclingKey={pose.url} cachePolicy="disk"
            contentFit="contain" accessible accessibilityLabel={`${name}, pose ${index + 1}`}
            style={[styles.largeImage, lightArt && styles.lightArt]} />}
          <Text style={s.caption}>{pose.author === image.source ? pose.author : `${pose.author} · ${image.source}`}</Text>
          {pose.adaptedFrom && <>
            <Text style={s.caption}>Adapted from {pose.adaptedFrom.name} · {pose.adaptedFrom.changes}</Text>
            <CreditLink label={`${pose.adaptedFrom.name} source`} url={pose.adaptedFrom.url} />
          </>}
          <CreditLink label="Image source" url={pose.sourceUrl} />
        </View>)}
      </View>
      {image.license && <CreditLink label={image.license.name} url={image.license.url} />}
    </View>}
    {editable && <View style={styles.credit}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Equipment: ${selectedName}`}
        accessibilityState={{ expanded: !!draft }} disabled={saving}
        onPress={() => {
          setError('');
          setDraft(draft ? undefined : {
            choice: preference?.equipment ?? 'unknown', bar: preference?.smithBarWeight?.value.toString() ?? '',
            unit: preference?.smithBarWeight?.unit ?? weight?.unit ?? 'kg',
          });
        }} style={styles.equipmentButton}>
        <Text style={s.caption}>Equipment · {selectedName} ▾</Text>
      </Pressable>
      {draft && <View style={styles.editor}>
        <EquipmentOptions value={draft.choice} onChange={choice => setDraft({ ...draft, choice })} disabled={saving} resetLabel="Default" />
        {draft.choice === 'smith_machine' && <TextInput value={draft.bar} keyboardType="decimal-pad"
          onChangeText={bar => setDraft({ ...draft, bar })} editable={!saving}
          accessibilityLabel={`Optional Smith bar weight in ${draft.unit}`} placeholder={`Bar weight (${draft.unit}, optional)`}
          placeholderTextColor={colors.quiet} style={s.input} />}
        {!!error && <Text style={s.caption} accessibilityLiveRegion="polite">{error}</Text>}
        <Button label="Save equipment" secondary disabled={saving} onPress={() => { void saveEquipment(); }} />
      </View>}
    </View>}
  </View>;
}

export function EquipmentOptions({ value, onChange, disabled, resetLabel = 'Unknown' }: {
  value: CustomEquipment; onChange: (equipment: CustomEquipment) => void; disabled?: boolean; resetLabel?: string;
}) {
  return <View style={styles.equipmentOptions} accessibilityRole="radiogroup">
    {customEquipmentOptions.map(([option, label]) => <Pressable key={option} accessibilityRole="radio"
      accessibilityState={{ checked: value === option, disabled }} disabled={disabled}
      style={[styles.equipmentOption, value === option && styles.equipmentSelected]} onPress={() => onChange(option)}>
      <Text style={value === option ? s.accent : s.body}>{option === 'unknown' ? resetLabel : label}</Text>
    </Pressable>)}
  </View>;
}

function CreditLink({ label, url }: { label: string; url: string }) {
  return <Pressable accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL(url).catch(() => {}); }}>
    <Text style={[s.caption, s.accent]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  artwork: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 0 },
  stackedRow: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  naturalSize: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  label: { flex: 1, gap: 4 },
  select: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 8 },
  thumbnail: {
    width: 64, height: 64, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: colors.line,
    backgroundColor: '#202023', alignItems: 'center', justifyContent: 'center',
  },
  image: { ...StyleSheet.absoluteFill },
  credit: { paddingTop: 8, gap: 4 },
  poses: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pose: { flexGrow: 1, flexBasis: 120, gap: 4 },
  largeImage: { height: 112, borderRadius: 8, backgroundColor: '#202023' },
  lightArt: { backgroundColor: '#fff' },
  equipmentButton: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  editor: { gap: 8 },
  equipmentOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  equipmentOption: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 12 },
  equipmentSelected: { borderColor: colors.lime },
  link: { minHeight: 48, justifyContent: 'center' },
});
