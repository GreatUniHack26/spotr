import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { defaultExerciseCatalogue, makeWorkoutCommands, parseCommand } from '@spotr/domain';
import { commitCommand } from '../src/data/commands.ts';
import { adjustRestTimer, remainingRestSeconds, restTimerAfterCommit, restoreRestTimer } from '../src/restTimer.ts';

test('only configured exercises start rest; correction, repeat, undo and restore honor that rest', async () => {
  let now = 10_000;
  const events = [];
  const store = {
    async listEvents() { return events.slice(); },
    async append(stream_id, body) {
      const event = { id: randomUUID(), stream_id, device_id: 'device', lamport: events.length + 1, ...body };
      events.push(event);
      return event;
    },
  };
  const commands = makeWorkoutCommands(store, { uuid: randomUUID, now: () => new Date(now).toISOString(), timezone: () => 'UTC' });
  let timer = null;
  async function run(text, source = 'manual') {
    const { intent } = parseCommand({ text }, defaultExerciseCatalogue);
    const next = await commitCommand(store, commands, intent, source, 'confirmed');
    timer = restTimerAfterCommit(timer, next.at(-1), commands.project(next), now);
    return timer;
  }
  async function configureRest(restSeconds) {
    const { activeBlock, streamId } = commands.project(events);
    return store.append(streamId, { event_type: 'command', target_event_id: null, payload: {
      source: 'template', operations: [{ op: 'block.put', block: { ...activeBlock, restSeconds } }],
    } });
  }
  assert.equal(await run('start bench press'), null);
  assert.equal(await run('60 kg for 8'), null);
  const offWorkout = commands.project(events);
  const oldDeadline = JSON.stringify({ setId: offWorkout.sets[0].record.id, endsAt: 100_000 });
  assert.equal(restoreRestTimer(oldDeadline, offWorkout, now), null);
  await configureRest(90);
  const first = await run('60 kg for 8');
  assert.equal(first.endsAt, 100_000);
  const persisted = JSON.stringify({ setId: first.setId, endsAt: first.endsAt });
  assert.deepEqual(restoreRestTimer(persisted, commands.project(events), 35_000), first);
  assert.equal(restoreRestTimer(persisted, commands.project(events), first.endsAt), null);
  assert.equal(restoreRestTimer(persisted, null, 35_000), null);
  assert.equal(restoreRestTimer('invalid', commands.project(events), 35_000), null);
  now += 3_000;
  assert.equal(await run('that was 7 reps', 'voice'), first);
  const repeat = await run('same again', 'voice');
  assert.notEqual(repeat.setId, first.setId);
  assert.equal(repeat.endsAt, 103_000);
  assert.equal(await run('undo last set'), null);
  await configureRest(45);
  assert.equal((await run('60 kg for 8')).endsAt, 58_000);
  await configureRest(0);
  assert.equal(await run('60 kg for 8'), null);
  await configureRest(900);
  assert.equal((await run('60 kg for 8')).endsAt, 613_000);
  assert.equal(await run('squat 60 kg for 8', 'voice'), null);
});

test('countdown uses the deadline despite delayed ticks and adjustment never revives an expired timer', () => {
  const timer = { setId: 'set', endsAt: 90_000, complete: false };
  assert.equal(remainingRestSeconds(timer.endsAt, 1), 90);
  assert.equal(remainingRestSeconds(timer.endsAt, 61_050), 29);
  assert.equal(remainingRestSeconds(timer.endsAt, 92_000), 0);
  assert.equal(adjustRestTimer(timer, 1, 60_000).endsAt, 105_000);
  assert.equal(adjustRestTimer(timer, -1, 60_000).endsAt, 75_000);
  assert.equal(adjustRestTimer(timer, -1, 84_000).endsAt, 85_000);
  assert.equal(adjustRestTimer(timer, -1, 89_500).endsAt, 90_000);
  assert.equal(adjustRestTimer(timer, 1, 90_000), timer);
  const nearCap = { ...timer, endsAt: 595_000 };
  const capped = adjustRestTimer(nearCap, 1, 0);
  assert.equal(capped.endsAt, 600_000);
  assert.equal(adjustRestTimer(capped, 1, 0), capped);
  assert.equal(adjustRestTimer(capped, -1, 0).endsAt, 585_000);
});
