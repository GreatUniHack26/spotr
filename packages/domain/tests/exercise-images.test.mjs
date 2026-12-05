import assert from 'node:assert/strict';
import test from 'node:test';
import { exerciseImage } from '../src/exerciseImages.ts';
import { defaultExerciseCatalogue } from '../src/exercises.ts';
import { artRelease } from '../src/generatedExerciseArt.ts';

test('verified art wins over the pinned generated fallback; unlisted IDs have no image', () => {
  const bench = defaultExerciseCatalogue.find(row => row.name === 'Barbell Bench Press - Medium Grip');
  const facePull = defaultExerciseCatalogue.find(row => row.name === 'Face Pull');
  const original = { ...artRelease };
  const revision = 'a'.repeat(40);
  try {
    artRelease.slugs = { [bench.id]: 'bench-press', [facePull.id]: 'face-pull' };
    artRelease.revision = '';
    assert.equal(exerciseImage(facePull.id), undefined);
    artRelease.revision = revision;
    assert.equal(exerciseImage(bench.id).source, 'Workout Guide');
    assert.equal(exerciseImage(bench.id).license.name, 'CC BY-SA 4.0');
    const generated = exerciseImage(facePull.id);
    assert.equal(generated.source, 'Spotr (AI-generated)');
    assert.equal(generated.poses[0].author, generated.source);
    const path = `${revision}/database/catalogue/generated-art/face-pull.webp`;
    assert.equal(generated.poses[0].url, `https://raw.githubusercontent.com/GreatUniHack26/spotr/${path}`);
    assert.equal(generated.poses[0].sourceUrl, `https://github.com/GreatUniHack26/spotr/blob/${path}`);
    assert.equal(generated.license, undefined);
    assert.equal(exerciseImage('custom-face-pull'), undefined);
    assert.equal(exerciseImage('constructor'), undefined);
  } finally {
    Object.assign(artRelease, original);
  }
});

test('the reviewed release uses generated art for Iron Cross and machine Donkey Calf Raises', () => {
  for (const [name, slug] of [['Iron Cross', 'iron-cross'], ['Donkey Calf Raises', 'donkey-calf-raises']]) {
    const { id } = defaultExerciseCatalogue.find(row => row.name === name);
    const image = exerciseImage(id);
    assert.equal(image.source, 'Spotr (AI-generated)');
    assert.ok(image.poses[0].url.endsWith(`/${artRelease.revision}/database/catalogue/generated-art/${slug}.webp`));
  }
});
