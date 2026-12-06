import { defaultExerciseCatalogue } from './exercises.ts';
import type { Exercise } from './voice.ts';
import type { SetRecord } from './workout.ts';

type WeightUnit = 'kg' | 'lb';
export type ImportedSet = {
  type: SetRecord['set_type'];
  reps?: number;
  weight?: { value: number; unit: WeightUnit };
  assistance?: { value: number; unit: WeightUnit };
  rest?: number;
  duration?: number;
  distance?: number;
  rpe?: number;
  notes: string;
};
export type ImportedExercise = { name: string; notes: string; superset: number | undefined; sets: ImportedSet[] };
export type ImportedRoutine = { name: string; notes: string; exercises: ImportedExercise[] };

const malformed = () => new Error('The source contains incomplete or invalid routine data.');
const object = (value: unknown) => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw malformed();
  return value as Record<string, unknown>;
};
const items = (value: unknown) => { if (!Array.isArray(value)) throw malformed(); return value.map(object); };
function name(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw malformed();
  return value.trim();
}
function notes(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }
function number(value: unknown, integer = false) {
  if (value == null || value === '') return undefined;
  const result = typeof value === 'string' && /^-?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()) ? Number(value) : value;
  if (typeof result !== 'number' || !Number.isFinite(result) || (integer && !Number.isSafeInteger(result))) throw malformed();
  return result;
}
function nonnegative(value: unknown, integer = false) {
  const result = number(value, integer);
  if (result !== undefined && result < 0) throw malformed();
  return result;
}
function exertion(value: unknown) {
  const result = nonnegative(value);
  if (result !== undefined && result > 10) throw malformed();
  return result;
}

function setType(type: unknown): ImportedSet['type'] {
  if (type === 'drop_set') return 'dropset';
  if (type === 'warmup' || type === 'failure' || type === 'dropset') return type;
  return type == null || type === 'normal' || type === 'working' ? 'working' : 'other';
}

function hevySet(set: Record<string, unknown>, rest?: number): ImportedSet {
  const reps = nonnegative(set.reps, true);
  const kg = number(set.weight_kg);
  const value = kg ?? number(set.weight_lbs);
  const unit = kg === undefined ? 'lb' : 'kg';
  const range = set.rep_range == null ? {} : object(set.rep_range);
  const start = nonnegative(range.start, true);
  const end = nonnegative(range.end, true);
  const custom = nonnegative(set.custom_metric);
  return {
    type: setType(set.type), reps,
    weight: value === undefined || value < 0 ? undefined : { value, unit },
    assistance: value !== undefined && value < 0 ? { value: -value, unit } : undefined,
    rest, distance: nonnegative(set.distance_meters), duration: nonnegative(set.duration_seconds),
    notes: [notes(set.notes), start !== undefined && end !== undefined ? `${start}–${end} reps` : '',
      custom !== undefined ? `Hevy custom metric: ${custom}` : ''].filter(Boolean).join('\n'),
  };
}

function indexed(rows: unknown) {
  return items(rows).map((row, i) => ({ row, index: nonnegative(row.index, true) ?? i }))
    .sort((a, b) => a.index - b.index).map(({ row }) => row);
}

export function parseHevyRoutinePage(input: unknown) {
  const page = object(input);
  const pageCount = nonnegative(page.page_count, true);
  if (pageCount === undefined) throw malformed();
  const routines: ImportedRoutine[] = items(page.routines).map(routine => ({
    name: name(routine.title), notes: notes(routine.notes ?? routine.description),
    exercises: indexed(routine.exercises).map(exercise => {
      const rest = nonnegative(exercise.rest_seconds, true);
      return {
        name: name(exercise.title), notes: notes(exercise.notes), superset: nonnegative(exercise.superset_id, true),
        sets: indexed(exercise.sets).map(set => hevySet(set, rest)),
      };
    }),
  }));
  return { pageCount, routines };
}

function csv(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '';
  let quoted = false, closed = false;
  const finishField = () => { row.push(field); field = ''; closed = false; };
  const finishRow = () => { finishField(); if (row.some(cell => cell.trim())) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (char === separator) finishField();
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      finishRow();
    } else if (!closed && !field && char === '"') quoted = true;
    else if (closed || char === '"') throw malformed();
    else field += char;
  }
  if (quoted) throw malformed();
  finishRow();
  return rows;
}

type CsvFields = {
  title: string; date: string; exercise: string; order: string; notes: string; exerciseNotes?: string;
};
const hevyFields: CsvFields = {
  title: 'title', date: 'start_time', exercise: 'exercise_title', order: 'set_index',
  notes: 'description', exerciseNotes: 'exercise_notes',
};
const strongFields: CsvFields = {
  title: 'workout name', date: 'date', exercise: 'exercise name', order: 'set order', notes: 'workout notes',
};

function strongSet(row: Record<string, string>, unit: WeightUnit): ImportedSet {
  const decimal = (value?: string) => value?.replace(',', '.');
  const value = number(decimal(row.weight));
  const order = row['set order']?.toLowerCase();
  const type = order === 'w' ? 'warmup' : order === 'd' ? 'dropset' : order === 'f' ? 'failure' : 'working';
  const distance = nonnegative(decimal(row.distance));
  return {
    type, weight: value === undefined || value < 0 ? undefined : { value, unit },
    assistance: value !== undefined && value < 0 ? { value: -value, unit } : undefined,
    reps: nonnegative(row.reps, true), duration: nonnegative(decimal(row.seconds)),
    distance: distance === undefined ? undefined : distance * (unit === 'kg' ? 1000 : 1609.344),
    rpe: exertion(decimal(row.rpe)), notes: notes(row.notes),
  };
}

function workoutTime(start: string) {
  const hevy = /^(\d{1,2}) ([a-z]{3}) (\d{4}),\s*(\d{2}:\d{2}(?::\d{2})?)$/i.exec(start);
  if (hevy) {
    const [, day, month, year, time] = hevy;
    const monthIndex = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(month.toLowerCase());
    return monthIndex < 0 ? NaN : Date.parse(`${year}-${String(monthIndex + 1).padStart(2, '0')}-${day.padStart(2, '0')}T${time}Z`);
  }
  const normalized = start.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
  return Date.parse(normalized);
}

function hevyCsvSet(row: Record<string, string>): ImportedSet {
  const km = nonnegative(row.distance_km);
  const miles = km === undefined ? nonnegative(row.distance_miles) : undefined;
  return {
    ...hevySet({ ...row, type: row.set_type, distance_meters: km !== undefined ? km * 1000 : miles !== undefined ? miles * 1609.344 : undefined }),
    rpe: exertion(row.rpe),
  };
}

type CsvSession = { time: number; workoutNumber?: number; routine: ImportedRoutine; lastOrder?: number };

export function parseWorkoutCsv(text: string, strongUnit: WeightUnit): ImportedRoutine[] {
  const contents = text.replace(/^\uFEFF/, '');
  const headerLine = contents.split(/\r?\n/, 1)[0];
  const [rawHeader, ...rows] = csv(contents, headerLine.includes(';') ? ';' : ',');
  const header = rawHeader?.map(cell => cell.trim().toLowerCase());
  const supported = (fields: CsvFields) => [fields.title, fields.date, fields.exercise, fields.order].every(key => header?.includes(key));
  const fields = supported(hevyFields) ? hevyFields : supported(strongFields) ? strongFields : undefined;
  if (!fields || !header || new Set(header).size !== header.length) throw new Error('Choose a Hevy or Strong workout CSV export.');
  const sessions = new Map<string, CsvSession>();
  for (const cells of rows) {
    if (cells.length !== header.length) throw malformed();
    const row = Object.fromEntries(header.map((key, i) => [key, cells[i].trim()]));
    const title = name(row[fields.title]);
    const start = name(row[fields.date]);
    const time = workoutTime(start);
    if (!Number.isFinite(time)) throw new Error('The CSV contains an unrecognized workout date.');
    const workoutId = fields === strongFields ? row['workout #'] || undefined : undefined;
    const key = JSON.stringify([title, start, workoutId]);
    let session = sessions.get(key);
    if (!session) {
      const workoutNumber = workoutId && /^\d+$/.test(workoutId) ? Number(workoutId) : undefined;
      session = { time, workoutNumber, routine: { name: title, notes: notes(row[fields.notes]), exercises: [] } };
      sessions.set(key, session);
    }
    const exerciseName = name(row[fields.exercise]);
    const orderText = row[fields.order];
    const order = /^\d+$/.test(orderText) ? Number(orderText) : undefined;
    const prior = session.routine.exercises.at(-1);
    const superset = fields === hevyFields ? nonnegative(row.superset_id, true) : undefined;
    const exercise = prior?.name === exerciseName && prior.superset === superset &&
      (order === undefined || session.lastOrder === undefined || order > session.lastOrder)
      ? prior : { name: exerciseName, notes: '', superset, sets: [] };
    if (exercise !== prior) session.routine.exercises.push(exercise);
    if (fields.exerciseNotes && !exercise.notes) exercise.notes = notes(row[fields.exerciseNotes]);
    session.lastOrder = order ?? (exercise === prior ? session.lastOrder : undefined);
    exercise.sets.push(fields === hevyFields ? hevyCsvSet(row) : strongSet(row, strongUnit));
  }
  const latest = new Map<string, CsvSession>();
  for (const session of sessions.values()) {
    const earlier = latest.get(session.routine.name);
    if (!earlier || session.time > earlier.time ||
      (session.time === earlier.time && session.workoutNumber !== undefined && earlier.workoutNumber !== undefined &&
        session.workoutNumber > earlier.workoutNumber)) latest.set(session.routine.name, session);
  }
  return [...latest.values()].map(({ routine }) => routine);
}

const normalize = (value: string) => value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\bpull ups\b/g, 'pullups').replace(/\bpush ups\b/g, 'pushups');
const tokens = (value: string) => normalize(value).split(' ').sort().join(' ');
const catalogue = defaultExerciseCatalogue.map(exercise => ({
  exercise, name: normalize(exercise.name), aliases: exercise.aliases.map(normalize),
  tokenKeys: [exercise.name, ...exercise.aliases, exercise.name.replace(/ - Medium Grip$/, '')].map(tokens),
}));

export function matchImportedExercise(value: string): Exercise | undefined {
  const key = normalize(value);
  if (!key) return undefined;
  const tokenKey = tokens(value);
  for (const matches of [
    catalogue.filter(entry => entry.name === key),
    catalogue.filter(entry => entry.aliases.includes(key)),
    catalogue.filter(entry => entry.tokenKeys.includes(tokenKey)),
  ]) {
    if (matches.length) return matches.length === 1 ? matches[0].exercise : undefined;
  }
}
