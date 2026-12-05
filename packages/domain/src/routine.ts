import type { ImportedRoutine, ImportedSet } from './routineImport.ts';
import type { Exercise } from './voice.ts';
import type { Block, Group, Measurement, Operation, SetRecord, WorkoutEvent } from './workout.ts';

export type SavedRoutine = { id: string; name: string; notes: string; groups: Group[]; blocks: Block[]; sets: SetRecord[] };

function targets(set: ImportedSet): Measurement[] {
  const result: Measurement[] = [];
  const add = (id: string, code: string, label: string, dimension: string, unit: string, value?: number) => {
    if (value !== undefined) result.push({ measurement_id: `00000000-0000-4000-8000-0000000000${id}`, code, label, dimension, unit, value });
  };
  add('01', 'reps', 'Repetitions', 'count', 'rep', set.reps);
  if (set.weight) add('02', 'weight', 'Combined external weight', 'mass', set.weight.unit, set.weight.value);
  if (set.assistance) add('03', 'assistance', 'Assistance weight', 'mass', set.assistance.unit, set.assistance.value);
  add('04', 'duration', 'Duration', 'time', 's', set.duration);
  add('05', 'distance', 'Distance', 'length', 'm', set.distance);
  add('06', 'rpe', 'Rate of perceived exertion', 'rating', 'score', set.rpe);
  add('08', 'rest', 'Actual rest duration', 'time', 's', set.rest);
  return result;
}

export async function compileRoutineImport(routine: ImportedRoutine, uuid: () => string, resolve: (name: string) => Promise<Exercise>) {
  const operations: Operation[] = [{ op: 'routine.create', name: routine.name, notes: routine.notes }];
  const groups = new Map<number, string>();
  for (const [position, exercise] of routine.exercises.entries()) {
    const resolved = await resolve(exercise.name);
    let groupId: string | null = null;
    if (exercise.superset !== undefined) {
      groupId = groups.get(exercise.superset) ?? null;
      if (!groupId) {
        groupId = uuid();
        groups.set(exercise.superset, groupId);
        operations.push({ op: 'group.put', group: {
          id: groupId, label: 'Superset', kind: 'superset', position, rest_seconds: 0,
        } });
      }
    }
    const blockId = uuid();
    operations.push({ op: 'block.put', block: {
      id: blockId, exercise_id: resolved.id, exercise_name: resolved.name,
      category: resolved.category, position, group_id: groupId, notes: exercise.notes,
    } });
    for (const [position, set] of exercise.sets.entries()) {
      operations.push({ op: 'set.put', corrects_event_id: null, set: {
        id: uuid(), block_id: blockId, position, set_type: set.type, status: 'planned', targets: targets(set), actual: [],
        review_state: 'unreviewed', performed_at: null, notes: set.notes,
      } });
    }
  }
  return operations;
}

export function importedRoutineFromEvent(event: WorkoutEvent): SavedRoutine | null {
  if (event.event_type !== 'command' || event.payload.source !== 'import') return null;
  const meta = event.payload.operations.find(op => op.op === 'routine.create');
  if (!meta || meta.op !== 'routine.create') return null;
  const routine: SavedRoutine = { id: event.stream_id, name: meta.name, notes: meta.notes, groups: [], blocks: [], sets: [] };
  for (const operation of event.payload.operations) {
    if (operation.op === 'group.put') routine.groups.push(operation.group);
    if (operation.op === 'block.put') routine.blocks.push(operation.block);
    if (operation.op === 'set.put') routine.sets.push(operation.set);
  }
  return routine;
}
