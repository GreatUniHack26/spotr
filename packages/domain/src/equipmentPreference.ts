export type PreferredEquipment = 'barbell' | 'dumbbell' | 'kettlebell' | 'machine' | 'cable' | 'bodyweight' | 'smith_machine';
export type EquipmentPreference = { equipment: PreferredEquipment; smithBarWeight?: { value: number; unit: 'kg' | 'lb' } };

const mentions: readonly [PreferredEquipment, RegExp][] = [
  ['smith_machine', /\bsmith(?:\s+machine)?\b/i],
  ['dumbbell', /\b(?:dumbbells?|dbs?)\b/i],
  ['barbell', /\bbarbells?\b/i],
  ['kettlebell', /\b(?:kettlebells?|kbs?)\b/i],
  ['cable', /\bcables?\b/i],
  ['machine', /\b(?:weight\s+)?machines?\b/i],
  ['bodyweight', /\bbody[ -]?weight\b/i],
];

/** Look for explicit equipment in a resolved exercise phrase, not in unrelated transcript clauses. */
export function extractEquipmentPreference(exercisePhrase: string): EquipmentPreference | undefined {
  if (/\b(?:or|not|without|instead)\b/i.test(exercisePhrase)) return;
  const smith = mentions[0][1];
  const isSmith = smith.test(exercisePhrase);
  const rest = exercisePhrase.replace(smith, '');
  const found = [...(isSmith ? ['smith_machine' as const] : []),
    ...mentions.slice(1).filter(([, label]) => label.test(rest)).map(([equipment]) => equipment)];
  if (found.length === 1) return { equipment: found[0] };
}
