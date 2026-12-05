import type { Intent, SetRecord, Source, WorkoutCommands, WorkoutStore } from '@spotr/domain';

export async function commitCommand(
  store: WorkoutStore, commands: WorkoutCommands, intent: Intent, source: Source, review: SetRecord['review_state'],
) {
  const events = await store.listEvents();
  const event = await commands.execute(intent, commands.project(events), source, review);
  return [...events, event];
}
