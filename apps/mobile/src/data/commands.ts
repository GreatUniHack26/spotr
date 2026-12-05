import { currentWorkout, type Intent, type SetRecord, type Source, type WorkoutCommands, type WorkoutStore } from '@spotr/domain';

export async function commitCommand(
  store: WorkoutStore, commands: WorkoutCommands, intent: Intent, source: Source, review: SetRecord['review_state'],
) {
  const events = await store.listEvents();
  const event = await commands.execute(intent, commands.project(events), source, review);
  return [...events, event];
}

export async function setActiveExerciseRest(store: WorkoutStore, blockId: string, restSeconds?: number) {
  const events = await store.listEvents();
  const state = currentWorkout(events);
  if (!state?.activeBlock || state.activeBlock.id !== blockId) throw new Error('The active exercise changed. Try again.');
  if ((state.activeBlock.restSeconds || undefined) === restSeconds) return events;
  const event = await store.append(state.streamId, {
    event_type: 'command', target_event_id: null,
    payload: { source: 'manual', operations: [{ op: 'block.put', block: { ...state.activeBlock, restSeconds } }] },
  }, events.length);
  return [...events, event];
}
