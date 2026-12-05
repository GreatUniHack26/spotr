import type { Unit } from './voice.ts';
import type { EquipmentPreference } from './equipmentPreference.ts';

export const customEquipmentOptions = [
  ['unknown', 'Unknown'], ['barbell', 'Barbell'], ['dumbbell', 'Dumbbell'],
  ['kettlebell', 'Kettlebell'], ['machine', 'Machine'], ['smith_machine', 'Smith machine'], ['cable', 'Cable'], ['bodyweight', 'Bodyweight'],
] as const;
export type CustomEquipment = typeof customEquipmentOptions[number][0];

const standardPlates = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] } as const;

function handHeldCount(exerciseName: string, implement: 'dumbbell' | 'kettlebell'): 1 | 2 | undefined {
  const name = exerciseName.toLowerCase().trim();
  if (/\b(?:double|twin|two)[ -](?:dumbbells?|kettlebells?)\b/.test(name)) return 2;
  if (/\b(?:(?:one|single)[ -]arm|unilateral|single (?:dumbbell|kettlebell)|goblet|turkish get[ -]?up)\b/.test(name)) return 1;
  if (implement === 'dumbbell' && /^(?:(?:flat|incline|decline|seated|standing) )?dumbbell (?:bench press|shoulder press|flyes|bicep curl)$/.test(name)) return 2;
  if (implement === 'dumbbell' && name === 'incline dumbbell press') return 2;
}

export function loadGuidance(equipment: readonly string[], target: number, unit: Unit,
  preference?: EquipmentPreference | null, exerciseName = ''): { text: string; speech: string } | null {
  if (!Number.isFinite(target) || target < 0) return null;
  const effective = preference ? [preference.equipment] : equipment;
  if (effective.includes('bodyweight')) return null;
  const unitSpoken = unit === 'kg' ? 'kilos' : 'pounds';
  const implement = effective.length === 1 ? effective[0] : undefined;
  const weight = `${target} ${unit}`;
  const spoken = `${target} ${unitSpoken}`;
  if (implement === 'dumbbell' || implement === 'kettlebell') {
    const count = handHeldCount(exerciseName, implement);
    if (!count) return { text: `${weight} total · ${implement}`, speech: `${spoken} total for the ${implement} exercise.` };
    const modifier = unit === 'kg' ? 'kilo' : 'pound';
    const load = target / count;
    const each = count === 2 ? ' in each hand' : '';
    return { text: `${load} ${unit} ${implement}${each}`, speech: `Grab a ${load}-${modifier} ${implement}${each}.` };
  }
  if (implement === 'cable') {
    return { text: `Set the stack to ${weight}`, speech: `Set the stack to ${spoken}.` };
  }
  if (implement === 'machine') {
    return { text: `Machine load: ${weight}`, speech: `Set the machine load to ${spoken}.` };
  }
  if (implement !== 'barbell' && implement !== 'smith_machine') return { text: weight, speech: `${spoken}.` };
  const smith = implement === 'smith_machine';
  const configured = smith ? preference?.smithBarWeight : undefined;
  const bar = smith ? configured ? Number((configured.unit === unit ? configured.value :
    unit === 'kg' ? configured.value * 0.45359237 : configured.value / 0.45359237).toFixed(2)) : 0 : unit === 'kg' ? 20 : 45;
  const smithPlatesOnly = smith && !configured;
  if (target < bar) return {
    text: `${weight} target is lighter than the ${bar} ${unit} bar`,
    speech: `Target is lighter than the ${bar} ${unitSpoken} bar.`,
  };
  const plates = standardPlates[unit];
  const step = 2 * plates[plates.length - 1];
  const steps = (target - bar) / step;
  const plateLoad = Math.ceil(steps - 0.5) * step;
  const closest = Number((bar + plateLoad).toFixed(2));
  const bySide = [];
  let remaining = plateLoad / 2;
  for (const plate of plates) {
    const count = Math.floor(remaining / plate);
    if (count) bySide.push({ count, plate });
    remaining -= count * plate;
  }
  const exact = Math.abs(target - closest) < 1e-6;
  const prefix = exact ? '' : `${weight} target · nearest with standard plates: ${closest} ${unit} · `;
  const speechPrefix = exact ? '' : `The target is ${spoken}. The nearest load with standard plates is ${closest} ${unitSpoken}. `;
  if (!bySide.length && smithPlatesOnly) return {
    text: `${prefix}Smith machine · no plates (bar not counted)`,
    speech: `${speechPrefix}Leave the Smith machine unloaded. Bar weight is not counted.`,
  };
  if (!bySide.length) return {
    text: `${prefix}${bar} ${unit} bar only`, speech: `${speechPrefix}Use the ${bar} ${unitSpoken} bar alone.`,
  };
  const plateText = bySide.map(({ count, plate }) => count === 1 ? `${plate} ${unit}` : `${count} × ${plate} ${unit}`).join(' + ');
  const plateSpeech = bySide.map(({ count, plate }) => `${count} plate${count === 1 ? '' : 's'} at ${plate} ${unitSpoken}`).join(' and ');
  if (smithPlatesOnly) return {
    text: `${prefix}Smith machine · ${plateText} per side (bar not counted)`,
    speech: `${speechPrefix}On the Smith machine, load ${plateSpeech} per side. Bar weight is not counted.`,
  };
  return { text: `${prefix}${bar} ${unit} bar + ${plateText} per side`,
    speech: `${speechPrefix}Use the ${bar} ${unitSpoken} bar with ${plateSpeech} per side.` };
}
