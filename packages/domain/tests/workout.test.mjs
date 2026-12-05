import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { defaultExerciseCatalogue, makeWorkoutCommands, parseCommand } from '@spotr/domain';

test('undoing the opening named set preserves its workout and later exercises', async () => {
  const events = [];
  const owner_id = randomUUID();
  const device_id = randomUUID();
  const now = () => '2026-12-05T09:00:00.000Z';
  const store = {
    listEvents: async () => events,
    async append(stream_id, body) {
      const order = events.length + 1;
      const event = {
        ...body, id: randomUUID(), stream_id, owner_id, device_id, schema_version: 1,
        occurred_at: now(), device_sequence: order, lamport: order,
      };
      events.push(event);
      return event;
    },
  };
  const commands = makeWorkoutCommands(store, { uuid: randomUUID, now, timezone: () => 'UTC' });
  const run = text => commands.execute(parseCommand({ text }, defaultExerciseCatalogue).intent,
    commands.project(events), 'voice', 'confirmed');
  const opening = await run('bench press, 80 kg for 8');
  const next = await run('start squat');
  await run('undo last set');

  const state = commands.project(events);
  assert.equal(state?.streamId, opening.stream_id);
  assert.deepEqual(state.blocks.map(block => block.id), [
    opening.payload.operations[1].block.id, next.payload.operations[0].block.id,
  ]);
  assert.equal(state.activeBlock.id, next.payload.operations[0].block.id);
  assert.equal(state.sets.length, 0);
  await assert.rejects(async () => run('undo last set'), /no set to undo/);

  assert.equal((await run('undo')).target_event_id, next.id);
  assert.equal(commands.project(events).sets.length, 0);
  assert.equal((await run('undo')).target_event_id, opening.id);
  assert.equal(commands.project(events), null);
});
