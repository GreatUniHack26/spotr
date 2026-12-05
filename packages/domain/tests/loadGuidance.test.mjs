import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue } from '@spotr/domain';
import { extractEquipmentPreference } from '@spotr/domain/equipmentPreference';
import { exerciseEquipment } from '@spotr/domain/exerciseEquipment';
import { loadGuidance } from '@spotr/domain/loadGuidance';

test('splits the combined load only for known pairs and keeps single-implement loads intact', () => {
  assert.deepEqual(loadGuidance(['dumbbell'], 40, 'kg', null, 'Dumbbell Bench Press'), {
    text: '20 kg dumbbell in each hand', speech: 'Grab a 20-kilo dumbbell in each hand.',
  });
  assert.equal(loadGuidance(['kettlebell'], 50, 'lb', null, 'Double Kettlebell Push Press').text, '25 lb kettlebell in each hand');
  const row = defaultExerciseCatalogue.find(exercise => exercise.name === 'Bent Over Two-Dumbbell Row');
  assert.equal(loadGuidance(exerciseEquipment[row.id], 40, 'kg', null, row.name).text, '20 kg dumbbell in each hand');
  assert.equal(loadGuidance(['dumbbell'], 40, 'kg', null, 'One-Arm Dumbbell Row').speech, 'Grab a 40-kilo dumbbell.');
  assert.equal(loadGuidance(['kettlebell'], 25, 'lb', null, 'Goblet Squat').text, '25 lb kettlebell');
  assert.equal(loadGuidance([], 40, 'kg', { equipment: 'dumbbell' }, 'Custom Press').text, '40 kg total · dumbbell');
});

test('uses neutral machine guidance, stack guidance for cable, and stays quiet for bodyweight', () => {
  const leveragePress = defaultExerciseCatalogue.find(exercise => exercise.name === 'Leverage Chest Press');
  assert.deepEqual(loadGuidance(exerciseEquipment[leveragePress.id], 40, 'kg'), {
    text: 'Machine load: 40 kg', speech: 'Set the machine load to 40 kilos.',
  });
  assert.equal(loadGuidance(['cable'], 40, 'kg').speech, 'Set the stack to 40 kilos.');
  assert.equal(loadGuidance(['bodyweight'], 0, 'kg'), null);
  assert.equal(loadGuidance([], 50, 'lb').text, '50 lb');
  assert.equal(loadGuidance(['barbell'], -1, 'kg'), null);
});

test('expresses barbell plate totals per side, including inexact and bar-only targets', () => {
  assert.equal(loadGuidance(['barbell'], 45, 'kg').text, '20 kg bar + 10 kg + 2.5 kg per side');
  assert.equal(loadGuidance(['barbell'], 135, 'lb').text, '45 lb bar + 45 lb per side');
  assert.equal(loadGuidance(['barbell'], 20, 'kg').text, '20 kg bar only');
  assert.match(loadGuidance(['barbell'], 42, 'kg').text, /42 kg target · nearest with standard plates: 42.5 kg/);
  assert.match(loadGuidance(['barbell'], 15, 'kg').text, /lighter than the 20 kg bar/);
});

test('stored equipment overrides the default and Smith never assumes a bar weight', () => {
  assert.equal(loadGuidance(['barbell'], 40, 'kg', { equipment: 'smith_machine' }).text,
    'Smith machine · 20 kg per side (bar not counted)');
  assert.equal(loadGuidance(['barbell'], 40, 'kg', { equipment: 'smith_machine', smithBarWeight: { value: 10, unit: 'kg' } }).text,
    '10 kg bar + 15 kg per side');
  assert.equal(loadGuidance(['smith_machine'], 0, 'kg').text, 'Smith machine · no plates (bar not counted)');
  const smith = defaultExerciseCatalogue.find(exercise => exercise.name === 'Smith Machine Bench Press');
  const squat = defaultExerciseCatalogue.find(exercise => exercise.name === 'Barbell Squat');
  assert.deepEqual(exerciseEquipment[smith.id], ['smith_machine']);
  assert.deepEqual(exerciseEquipment[squat.id], ['barbell']);
});

test('distinguishes a Smith machine target from the nearest standard-plate setup', () => {
  assert.deepEqual(loadGuidance(['smith_machine'], 61, 'kg'), {
    text: '61 kg target · nearest with standard plates: 60 kg · Smith machine · 25 kg + 5 kg per side (bar not counted)',
    speech: 'The target is 61 kilos. The nearest load with standard plates is 60 kilos. On the Smith machine, load 1 plate at 25 kilos and 1 plate at 5 kilos per side. Bar weight is not counted.',
  });
});

test('extracts equipment from explicit exercise phrases without guessing', () => {
  assert.deepEqual(extractEquipmentPreference('bench press on Smith machine'), { equipment: 'smith_machine' });
  assert.deepEqual(extractEquipmentPreference('smith machine bench'), { equipment: 'smith_machine' });
  assert.deepEqual(extractEquipmentPreference('dumbbell press'), { equipment: 'dumbbell' });
  assert.deepEqual(extractEquipmentPreference('barbell squat'), { equipment: 'barbell' });
  assert.equal(extractEquipmentPreference('squat'), undefined);
  assert.equal(extractEquipmentPreference('dumbbell or barbell press'), undefined);
  assert.equal(extractEquipmentPreference('bench press, not Smith machine'), undefined);
});
