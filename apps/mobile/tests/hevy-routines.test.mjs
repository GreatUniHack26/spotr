import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchHevyRoutines } from '../src/data/hevyRoutines.ts';

test('requests every page of routines directly from Hevy', async () => {
  const signal = new AbortController().signal;
  const paths = [];
  const request = async (url, options) => {
    const path = new URL(url);
    assert.equal(path.origin, 'https://api.hevyapp.com');
    assert.equal(path.pathname, '/v1/routines');
    assert.equal(options.headers['api-key'], 'fixture-key');
    assert.equal(options.signal, signal);
    paths.push(path.searchParams.get('page'));
    return Response.json({ page_count: 2, routines: [{ title: `Page ${paths.length}`, exercises: [] }] });
  };
  assert.deepEqual((await fetchHevyRoutines('fixture-key', signal, request)).map(routine => routine.name), ['Page 1', 'Page 2']);
  assert.deepEqual(paths, ['1', '2']);
});

test('reports unauthorized access without exposing the key or response body', async () => {
  await assert.rejects(fetchHevyRoutines('fixture-key', new AbortController().signal,
    async () => new Response('fixture-key', { status: 401 })), {
    message: 'Hevy rejected the API key. Check that it is active and you have Hevy Pro.',
  });
});
