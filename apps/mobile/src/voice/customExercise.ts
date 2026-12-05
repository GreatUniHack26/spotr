import type { Exercise, WorkoutEvent } from '@spotr/domain';

const numberWord = /^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|kilos?|kg|pounds?|lbs?)$/;
const notAName = /^(?:a|an|the|my|some|please|exercise|workout|session|routine|plan|day|rest|timer|set|sets|rep|reps|it|that|this|what|which|how|why|when|yes|no|okay|ok|um|uh|again|now|next|done|stop|cancel|undo|nothing)$/;

/**
 * The name for a new exercise said aloud ("start moon jumps" → "Moon Jumps"), or null when
 * the words don't look like an exercise name: numbers, commands, filler, or too long.
 */
export function newExerciseName(raw: string) {
  const words = raw.toLowerCase().replace(/[’']/g, '').replace(/[.!?,]+$/g, '').trim().split(/\s+/).filter(Boolean);
  const named = words.filter(word => !/^(?:a|an|the|my|some|please)$/.test(word));
  if (!named.length || named.length > 5 || named.some(word => !/^[a-z][a-z-]+$/.test(word) || numberWord.test(word))) return null;
  if (named.every(word => notAName.test(word))) return null;
  return named.map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
}

export function customExercise(name: string, uuid: () => string): Exercise {
  return { id: uuid(), name, category: 'strength', aliases: [] };
}

/** The catalogue plus exercises created by voice, rebuilt from the workout history. */
export function knownExercises(catalogue: readonly Exercise[], events: readonly WorkoutEvent[]) {
  const ids = new Set(catalogue.map(exercise => exercise.id));
  const names = new Set(catalogue.map(exercise => exercise.name.toLowerCase()));
  const custom: Exercise[] = [];
  for (const event of events) {
    if (event.event_type !== 'command') continue;
    for (const operation of event.payload.operations) {
      if (operation.op !== 'block.put') continue;
      const { exercise_id: id, exercise_name: name, category } = operation.block;
      if (ids.has(id) || names.has(name.toLowerCase())) continue;
      ids.add(id);
      names.add(name.toLowerCase());
      custom.push({ id, name, category, aliases: [] });
    }
  }
  return custom.length ? [...catalogue, ...custom] : catalogue;
}

const nameKey = (name: string) => name.toLowerCase()
  .replace(/\s+[-–—]\s+medium grip$/, '')
  .replace(/[^a-z]+/g, '')
  .replace(/(?:es|s)$/, '');

/** "Pullups", "Pull-Ups" and "pull up" are the same exercise name. */
export function sameName(a: string, b: string) {
  const x = nameKey(a);
  const y = nameKey(b);
  return !!x && (x === y || x === `weighted${y}` || y === `weighted${x}`);
}

/** The known exercise with the same name, ignoring spacing, hyphens and plurals. */
export function closestExercise(name: string, known: readonly Exercise[]) {
  return known.find(exercise => sameName(exercise.name, name));
}
