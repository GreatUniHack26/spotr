import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultExerciseCatalogue, estimatedOneRepMaxKg, profileSummary, publishedStrengthStandards, workoutHistory } from '@spotr/domain';
import { exerciseMuscles } from '../src/exerciseMuscles.ts';

const now = Date.parse('2026-12-05T12:00:00Z');
const input = { bodyweightKg: 80, comparisonSex: 'male' };
const bench = defaultExerciseCatalogue.find(item => item.name === 'Barbell Bench Press - Medium Grip');
const set = (weight = 80, reps = 8, unit = 'kg') => ({ id: 'set', block_id: 'block', position: 0,
  status: 'completed', set_type: 'working', review_state: 'confirmed', actual: [
    { code: 'weight', value: weight, unit }, { code: 'reps', value: reps, unit: 'rep' },
  ], targets: [], notes: '', performed_at: '2026-12-04T12:30:00Z' });
function fixture({ stream = 'workout', date = '2026-12-04', exercise = bench, record = set(), status = 'completed' } = {}) {
  const event = (id, operations, order) => ({ id: `${stream}-${id}`, stream_id: stream, owner_id: 'owner', device_id: 'device', device_sequence: order, lamport: order, schema_version: 1, occurred_at: `${date}T12:00:00Z`, event_type: 'command', target_event_id: null, payload: { source: 'manual', operations } });
  const workout = { name: 'Push', notes: '', started_at: `${date}T12:00:00Z`, timezone: 'UTC' };
  return [event('start', [{ op: 'workout.create', ...workout, routine_snapshot: null },
    { op: 'block.put', block: { id: 'block', exercise_id: exercise.id, exercise_name: exercise.name, category: exercise.category, position: 0, group_id: null, notes: '' } }], 1),
  event('set', [{ op: 'set.put', set: record, corrects_event_id: null }], 2),
  ...(status === 'active' ? [] : [event('end', [{ op: 'workout.update', ...workout, status, ended_at: `${date}T13:00:00Z` }], 3)])];
}

test('empty profile has zero totals and no fabricated ranks', () => {
  const result = profileSummary([], null, now);
  assert.equal(result.completedCount, 0);
  assert.equal(result.totalSets, 0);
  assert.equal(result.history.length, 0);
  assert.ok(result.groups.every(item => !item.rank && item.sets === 0));
});

test('every catalogue entry has explicit primary muscle mapping, never a name heuristic', () => {
  assert.equal(Object.keys(exerciseMuscles).length, defaultExerciseCatalogue.length);
  assert.ok(defaultExerciseCatalogue.every(item => Array.isArray(exerciseMuscles[item.id])));
  assert.deepEqual(exerciseMuscles[bench.id], ['chest']);
});

test('history replays corrections, undo and restore without double-counting and excludes archived streams', () => {
  const events = fixture();
  const correction = { ...events[1], id: 'correction', lamport: 4, payload: { source: 'manual', operations: [{ op: 'set.put', set: set(100, 1), corrects_event_id: events[1].id }] } };
  events.push(correction);
  assert.equal(profileSummary(events, input, now).groups[0].rank.tier, 'Intermediate');
  events.push({ ...events[1], id: 'undo', lamport: 5, event_type: 'undo', target_event_id: 'correction', payload: {} });
  assert.equal(profileSummary(events, input, now).totalSets, 1);
  assert.equal(profileSummary(events, input, now).volumeKg, 640);
  events.push({ ...events[1], id: 'restore', lamport: 6, event_type: 'restore', target_event_id: 'correction', payload: {} });
  assert.equal(profileSummary(events, input, now).volumeKg, 100);
  events.push({ ...events[1], id: 'archive', lamport: 7, payload: { source: 'manual', operations: [{ op: 'stream.archive' }] } });
  assert.equal(workoutHistory(events).length, 0);
});

test('recent completed benchmark lifts produce sex/bodyweight normalized reference tiers', () => {
  const result = profileSummary(fixture({ record: set(100, 1) }), input, now);
  assert.equal(result.completedCount, 1);
  assert.equal(result.groups[0].rank.tier, 'Intermediate');
  assert.equal(result.groups[0].rank.percentileFloor, 50);
  assert.equal(profileSummary(fixture({ record: set(100, 1) }), { bodyweightKg: 100, comparisonSex: 'male' }, now).groups[0].rank.tier, 'Novice');
  assert.equal(profileSummary(fixture({ record: set(100, 1) }), { bodyweightKg: 100, comparisonSex: 'female' }, now).groups[0].rank.tier, 'Intermediate');
});

test('mixed units give identical volume and estimated strength without altering history', () => {
  const metric = profileSummary(fixture({ record: set(80, 8) }), input, now);
  const imperialEvents = fixture({ record: set(80 / 0.45359237, 8, 'lb') });
  const before = structuredClone(imperialEvents);
  const imperial = profileSummary(imperialEvents, input, now);
  assert.ok(Math.abs(metric.volumeKg - imperial.volumeKg) < 1e-9);
  assert.deepEqual(metric.groups[0].rank, imperial.groups[0].rank);
  assert.deepEqual(imperialEvents, before);
});

test('exact imperial benchmark cutoffs are not lowered by floating-point conversion', () => {
  const imperialInput = { bodyweightKg: 160 * 0.45359237, comparisonSex: 'male' };
  const result = profileSummary(fixture({ record: set(200, 1, 'lb') }), imperialInput, now);
  assert.equal(result.groups[0].rank.tier, 'Intermediate');
  assert.equal(publishedStrengthStandards.rank(bench.name, 199.999 * 0.45359237, imperialInput).tier, 'Novice');
});

test('active, abandoned and stale workouts cannot establish current strength ranks', () => {
  const result = profileSummary([...fixture({ stream: 'active', status: 'active' }), ...fixture({ stream: 'old', date: '2026-01-01', record: { ...set(), performed_at: '2026-01-01T12:30:00Z' } }), ...fixture({ stream: 'abandoned', status: 'abandoned' })], input, now);
  assert.equal(result.history.length, 2);
  assert.equal(result.completedCount, 1);
  assert.equal(result.active.streamId, 'active');
  assert.equal(result.groups[0].rank, null);
});

test('late completion cannot refresh stale sets, and undated imports use workout start', () => {
  for (const performed_at of ['2026-01-01T12:30:00Z', null, '2027-01-01T12:30:00Z', 'invalid']) {
    const events = fixture({ date: '2026-01-01', record: { ...set(), performed_at } });
    events[2].payload.operations[0].ended_at = '2026-12-05T11:00:00Z';
    const result = profileSummary(events, input, now);
    assert.equal(result.totalSets, 1);
    assert.equal(result.groups[0].sets, 0);
    assert.equal(result.groups[0].rank, null);
  }
  const recent = profileSummary(fixture({ record: { ...set(), performed_at: null } }), input, now);
  assert.equal(recent.groups[0].sets, 1);
  assert.equal(recent.groups[0].rank.tier, 'Intermediate');
});

test('warmups, planned, flagged and high-rep sets do not establish ranks', () => {
  for (const patch of [{ set_type: 'warmup' }, { status: 'planned' }, { review_state: 'check_me' }, { actual: set(80, 11).actual }]) {
    assert.equal(profileSummary(fixture({ record: { ...set(), ...patch } }), input, now).groups[0].rank, null);
  }
  assert.equal(estimatedOneRepMaxKg(set(80, 1)), 80);
  assert.equal(estimatedOneRepMaxKg(set(0, 8)), null);
  assert.equal(estimatedOneRepMaxKg(set(Infinity, 8)), null);
  assert.equal(estimatedOneRepMaxKg(set(80, 1.5)), null);
});

test('routines, custom names and unsupported equipment cannot spoof a benchmark', () => {
  const events = fixture({ exercise: { ...bench, id: 'custom-id' } });
  events.push({ ...events[0], id: 'routine', stream_id: 'routine', payload: { source: 'import', operations: [{ op: 'routine.create', name: 'Plan', notes: '' }] } });
  const result = profileSummary(events, input, now);
  assert.equal(result.history.length, 1);
  assert.equal(result.groups[0].rank, null);
  assert.equal(result.unmappedSets, 1);
});

test('rank source is replaceable, and missing comparison details keep ranks unranked', () => {
  assert.equal(profileSummary(fixture(), null, now).groups[0].rank, null);
  const fake = { id: 'future-api', label: 'Verified aggregate', rank: () => ({ tier: 'Verified', percentileFloor: 50 }) };
  assert.equal(profileSummary(fixture(), input, now, fake).groups[0].rank.tier, 'Verified');
  assert.equal(publishedStrengthStandards.rank(bench.name, 1, input).tier, 'Below beginner');
  assert.equal(publishedStrengthStandards.rank(bench.name, 100, { ...input, bodyweightKg: 0 }), null);
});
