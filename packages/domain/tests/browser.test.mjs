import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { defaultExerciseCatalogue, parseCommand } from '@spotr/domain';

test('the workspace export resolves exercise names and aliases without a native runtime', () => {
  const exercise = defaultExerciseCatalogue.find(entry => entry.aliases.includes('flat bench'));
  assert.ok(exercise);
  for (const name of [exercise.name, 'flat bench']) {
    assert.deepEqual(parseCommand({ text: `start ${name}` }, defaultExerciseCatalogue)?.intent, {
      kind: 'start', exercise,
    });
  }
});

test('domain source stays free of Expo and React Native imports', async () => {
  const source = new URL('../src/', import.meta.url);
  const forbidden = /^(?:expo(?:[-/]|$)|react-native(?:[-/]|$)|@(?:expo|react-native|react-native-community)\/)/;
  for (const file of await readdir(source, { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const code = await readFile(new URL(file, source), 'utf8');
    for (const { fileName } of ts.preProcessFile(code, true, true).importedFiles) {
      assert.doesNotMatch(fileName, forbidden, `${file} imports ${fileName}`);
    }
  }
});
