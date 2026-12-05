// Tiny spoken-command parser for the landing page playground. It mirrors the phrasing of
// the app's real grammar (packages/domain/src/voice.ts on the voice-pipeline PR): start,
// log, correct, same again, undo, with an optional "hey spotr" wake phrase. It is a browser
// simulation only and does not replace that parser.
// No imports, so Node's test runner can load it directly.

export type Unit = 'kg' | 'lb';

export type Command =
  | { kind: 'start'; exercise: string }
  | { kind: 'set'; exercise: string | null; weight: number | null; unit: Unit | null; reps: number | null }
  | { kind: 'edit'; weight: number | null; reps: number | null }
  | { kind: 'repeat' }
  | { kind: 'undo' }
  | { kind: 'rest'; seconds: number }
  | { kind: 'confirm'; yes: boolean }
  | { kind: 'unknown' };

const EXERCISES = [
  'bench press',
  'incline bench',
  'overhead press',
  'shoulder press',
  'romanian deadlift',
  'deadlift',
  'front squat',
  'squat',
  'leg press',
  'lat pulldown',
  'pull up',
  'chin up',
  'barbell row',
  'row',
  'bicep curl',
  'curl',
  'tricep extension',
  'dip',
  'lunge',
  'hip thrust',
  'calf raise',
  'bench',
];

const DISPLAY: Record<string, string> = { bench: 'Bench press', row: 'Barbell row', curl: 'Bicep curl' };

const SMALL: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const isNumWord = (t: string) => t in SMALL || t in TENS || t === 'hundred';

/** Lowercases, strips punctuation and turns spelled-out numbers into digits. */
export function normalise(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/(\d)\s*(kg|kgs|lbs?)\b/g, '$1 $2')
    .replace(/(\d)x(\d)/g, '$1 x $2')
    // Commas and similar end a spoken number: "eighty, eight" is two numbers, not 88.
    .replace(/[,;!?]|\.(?!\d)/g, ' | ')
    .replace(/[^a-z0-9.|\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (t === '|') continue;
    const startsNumber = isNumWord(t) || (t === 'a' && raw[i + 1] === 'hundred');
    if (!startsNumber) {
      out.push(t);
      continue;
    }
    let total = 0;
    let current = 0;
    let j = i;
    if (raw[j] === 'a') {
      current = 1;
      j++;
    }
    for (; j < raw.length; j++) {
      const w = raw[j];
      if (w in SMALL) current += SMALL[w];
      else if (w in TENS) current += TENS[w];
      else if (w === 'hundred') current = (current || 1) * 100;
      else if (w === 'and' && j + 1 < raw.length && isNumWord(raw[j + 1]) && current >= 100) continue;
      else break;
    }
    total += current;
    // "and a half" / "point five"
    if (raw[j] === 'point' && raw[j + 1] && raw[j + 1] in SMALL) {
      total += SMALL[raw[j + 1]] / 10;
      j += 2;
    } else if (raw[j] === 'and' && raw[j + 1] === 'a' && raw[j + 2] === 'half') {
      total += 0.5;
      j += 3;
    }
    out.push(String(total));
    i = j - 1;
  }
  return out;
}

const UNIT_WORDS: Record<string, Unit> = {
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
};
const REP_WORDS = new Set(['rep', 'reps', 'times', 'repetitions']);
const isNum = (t: string | undefined) => t !== undefined && /^\d+(\.\d+)?$/.test(t);

export function parseCommand(text: string): Command {
  const tokens = normalise(text);
  // Wake phrase and filler, as the app strips them.
  while (tokens[0] && /^(hey|okay|ok|so|um|uh|please)$/.test(tokens[0])) {
    tokens.shift();
    if (tokens[0] === 'spotr' || tokens[0] === 'spotter') tokens.shift();
  }
  const joined = ` ${tokens.join(' ')} `;

  if (/ (undo|scratch that|delete that|remove that) /.test(joined)) return { kind: 'undo' };
  if (/^ (yes|yeah|yep|correct|confirm) $/.test(joined)) return { kind: 'confirm', yes: true };
  if (/^ (no|nope|cancel) $/.test(joined)) return { kind: 'confirm', yes: false };
  if (/ (same again|again|repeat|one more) /.test(joined)) return { kind: 'repeat' };

  const start = /^ (?:start|begin|switch to|move on to|moving on to) (?:exercise )?(.+) $/.exec(joined);
  // "start rest …" is a rest timer, not an exercise.
  if (start && !/^rest\b/.test(start[1])) {
    const key = EXERCISES.find((e) => ` ${start[1]} `.includes(` ${e} `));
    const name = key ?? start[1];
    return { kind: 'start', exercise: DISPLAY[name] ?? name[0].toUpperCase() + name.slice(1) };
  }

  if (/ rest /.test(joined)) {
    const i = tokens.findIndex(isNum);
    const n = i >= 0 ? Number(tokens[i]) : 2;
    const unit = tokens[i + 1] ?? 'minutes';
    const seconds = /^sec/.test(unit) ? n : n * 60;
    return { kind: 'rest', seconds: Math.round(seconds) };
  }

  let weight: number | null = null;
  let unit: Unit | null = null;
  let reps: number | null = null;
  const loose: number[] = [];

  tokens.forEach((t, i) => {
    if (!isNum(t)) return;
    const next = tokens[i + 1];
    const prev = tokens[i - 1];
    if (next && next in UNIT_WORDS) {
      weight = Number(t);
      unit = UNIT_WORDS[next];
    } else if ((next && REP_WORDS.has(next)) || prev === 'x' || prev === 'for' || prev === 'by') {
      reps = Number(t);
    } else {
      loose.push(Number(t));
    }
  });
  // "eighty, eight" -> weight then reps
  for (const n of loose) {
    if (weight === null && reps === null && loose.length > 1) weight = n;
    else if (weight === null && reps !== null) weight = n;
    else if (reps === null && weight !== null) reps = n;
    else if (weight === null) weight = n;
  }

  const correction = /^ (?:actually |no )|^ (?:correct|change|make|update|that was)\b/.test(joined);
  if (correction && (weight !== null || reps !== null)) {
    return { kind: 'edit', weight, reps };
  }

  const exerciseKey = EXERCISES.find((e) => joined.includes(` ${e} `)) ?? null;
  const exercise = exerciseKey ? (DISPLAY[exerciseKey] ?? exerciseKey[0].toUpperCase() + exerciseKey.slice(1)) : null;

  if (weight === null && reps === null && !exercise) return { kind: 'unknown' };
  return { kind: 'set', exercise, weight, unit, reps };
}
