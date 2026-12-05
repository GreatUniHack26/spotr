import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVoiceHandler, supabaseReserve } from '../src/server/voice.ts';

const DEVICE = '3f2b6c1e-8d4a-4f0e-9b7a-2c1d5e6f7a8b';
const env = { ELEVENLABS_API_KEY: 'xi_test' };
const allow = async () => true;

function upstream(calls, response = () => new Response('mp3', { status: 200 })) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    return response(url, init);
  };
}

test('status is ready only with a key and usage storage', async () => {
  const ready = createVoiceHandler({ env, reserve: allow });
  assert.equal((await ready(new Request('https://tryspotr.com/api/voice/status'))).status, 200);
  for (const handler of [createVoiceHandler({ env, reserve: null }), createVoiceHandler({ env: {}, reserve: allow })]) {
    const res = await handler(new Request('https://tryspotr.com/api/voice/status'));
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { status: 'not-configured' });
  }
});

test('POSTs need a device UUID and unknown routes 404', async () => {
  const voice = createVoiceHandler({ env, reserve: allow, fetchImpl: upstream([]) });
  const speak = (headers) =>
    voice(new Request('https://tryspotr.com/api/voice/speak', { method: 'POST', headers, body: '{"text":"Hi"}' }));
  assert.equal((await speak({})).status, 400);
  assert.equal((await speak({ 'X-Spotr-Device-Id': 'nope' })).status, 400);
  assert.equal((await voice(new Request('https://tryspotr.com/api/voice/other'))).status, 404);
});

test('speak streams ElevenLabs audio with the default voice and zero retention', async () => {
  const calls = [];
  const voice = createVoiceHandler({ env, reserve: allow, fetchImpl: upstream(calls) });
  const res = await voice(
    new Request('https://tryspotr.com/api/voice/speak', {
      method: 'POST',
      headers: { 'X-Spotr-Device-Id': DEVICE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Ready when you are.', voiceId: null }),
    }),
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/v1\/text-to-speech\/cgSgspJ2msm6clMCkdW9\/stream\?enable_logging=false$/);
  assert.equal(calls[0].init.headers['xi-api-key'], 'xi_test');
});

test('unknown voice IDs are rejected before any spend', async () => {
  let reserved = 0;
  const voice = createVoiceHandler({ env, reserve: async () => (reserved++, true), fetchImpl: upstream([]) });
  const res = await voice(
    new Request('https://tryspotr.com/api/voice/speak', {
      method: 'POST',
      headers: { 'X-Spotr-Device-Id': DEVICE },
      body: JSON.stringify({ text: 'Hi', voiceId: 'not-allowed' }),
    }),
  );
  assert.equal(res.status, 400);
  assert.equal(reserved, 0);
});

test('caps return 429 with Retry-After and never call ElevenLabs', async () => {
  const calls = [];
  const voice = createVoiceHandler({ env, reserve: async () => false, fetchImpl: upstream(calls), now: () => 86_400_000 * 10 + 1000 });
  const res = await voice(new Request('https://tryspotr.com/api/voice/realtime-token', { method: 'POST', headers: { 'X-Spotr-Device-Id': DEVICE } }));
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('Retry-After'), String(86_400 - 1));
  assert.equal(calls.length, 0);
});

test('a usage storage failure gives 503, not a free pass', async () => {
  const calls = [];
  const voice = createVoiceHandler({ env, reserve: async () => { throw new Error('down'); }, fetchImpl: upstream(calls) });
  const res = await voice(new Request('https://tryspotr.com/api/voice/realtime-token', { method: 'POST', headers: { 'X-Spotr-Device-Id': DEVICE } }));
  assert.equal(res.status, 503);
  assert.equal(calls.length, 0);
});

test('foreign browser origins are refused; same origin is fine', async () => {
  const voice = createVoiceHandler({ env, reserve: allow });
  const from = (origin) => voice(new Request('https://tryspotr.com/api/voice/status', { headers: { Origin: origin } }));
  assert.equal((await from('https://evil.example')).status, 403);
  assert.equal((await from('https://tryspotr.com')).status, 200);
});

test('supabaseReserve calls voice_reserve with the day, device and caps', async () => {
  const calls = [];
  const reserve = supabaseReserve({
    supabaseUrl: 'https://x.supabase.co/',
    serviceRoleKey: 'sb_secret_test',
    fetchImpl: async (url, init) => (calls.push({ url, init }), new Response('true', { status: 200 })),
  });
  assert.equal(await reserve(20427, DEVICE, 100, 30), true);
  assert.equal(calls[0].url, 'https://x.supabase.co/rest/v1/rpc/voice_reserve');
  assert.equal(calls[0].init.headers.apikey, 'sb_secret_test');
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(calls[0].init.body), { usage_day: 20427, device_id: DEVICE, daily_limit: 100, device_limit: 30 });
});

test('understand reads a sentence with the injected reader, counted in its own pool', async () => {
  const reserved = [];
  const handler = createVoiceHandler({
    env: { ELEVENLABS_API_KEY: 'k' },
    reserve: async (day, device, daily, perDevice, pool) => { reserved.push(pool); return true; },
    understand: async (text, context) => context?.unit === 'kg'
      ? { actions: [{ type: 'log', exercise: null, reps: 6, weight: 85, unit: 'kg', sets: 1, question: null }] } : null,
  });
  const post = body => handler(new Request('https://tryspotr.com/api/voice/understand', {
    method: 'POST', headers: { 'X-Spotr-Device-Id': '11111111-1111-4111-8111-111111111111', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
  const ok = await post({ text: 'another set 85 for six', context: { unit: 'kg' } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).actions[0].reps, 6);
  assert.deepEqual(reserved, ['understand']);
  assert.equal((await post({ text: 'x', context: { unit: 'stone' } })).status, 400);
  assert.equal((await post({ text: '', context: { unit: 'kg' } })).status, 400);
  const off = createVoiceHandler({ env: { ELEVENLABS_API_KEY: 'k' }, reserve: async () => true });
  const res = await off(new Request('https://tryspotr.com/api/voice/understand', { method: 'POST', body: '{}' }));
  assert.equal(res.status, 503);
});
