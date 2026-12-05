import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { cloudVoices, defaultCloudVoiceId, isCloudVoiceId } from '@spotr/domain';
import { createVoiceHandler } from '../../../services/voice-proxy/handler.mjs';

const redisUrl = 'https://redis.example.test';
const env = {
  ELEVENLABS_API_KEY: 'test-key', VOICE_REDIS_REST_URL: redisUrl, VOICE_REDIS_REST_TOKEN: 'test-token',
  VOICE_CORS_ORIGINS: 'https://pwa.example.test', VOICE_DAILY_LIMIT: '7', VOICE_DEVICE_DAILY_LIMIT: '3',
};
const deviceId = '26cfcee2-7ad3-49da-84a1-23b08f320fa3';
const handler = (send, overrides = env) => createVoiceHandler({
  env: overrides, fetch: send, defaultCloudVoiceId, isCloudVoiceId, now: () => 0,
});
const req = (route, options) => new Request(`https://app.example.test/api/voice/${route}`, options);
const post = (route, body, contentType = 'application/json') => req(route, {
  method: 'POST', body, headers: { 'X-Spotr-Device-Id': deviceId, 'Content-Type': contentType },
});

test('production voice status and preflight expose no credentials', async () => {
  const send = () => assert.fail('status/preflight should not call upstream');
  assert.deepEqual(await (await handler(send)(req('status'))).json(), { status: 'ready' });
  assert.equal((await handler(send, {})(req('status'))).status, 503);
  const response = await handler(send)(req('speak', { method: 'OPTIONS', headers: { Origin: 'https://pwa.example.test' } }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://pwa.example.test');
  assert.match(response.headers.get('access-control-allow-headers'), /X-Spotr-Device-Id/);
  assert.equal((await handler(send)(req('status', { headers: { Origin: 'https://no.example.test' } }))).status, 403);
});

test('production proxy forwards allowlisted TTS, batch audio, and realtime minting without a tester token', async () => {
  const calls = [];
  const voice = handler(async (url, options) => {
    if (url === redisUrl) {
      const quota = JSON.parse(options.body);
      assert.equal(quota[0], 'EVAL');
      assert.equal(quota[2], 2);
      assert.match(quota[4], new RegExp(deviceId));
      assert.deepEqual(quota.slice(5, 7), [7, 3]);
      return Response.json({ result: 1 });
    }
    assert.equal(options.headers['xi-api-key'], 'test-key');
    calls.push([url, options.body]);
    if (url.includes('single-use-token')) return Response.json({ token: 'ephemeral', extra: 'not forwarded' });
    if (options.body instanceof FormData) return Response.json({ text: 'eight reps', words: [] });
    return new Response('audio');
  });
  assert.equal((await voice(req('speak', { method: 'POST' }))).status, 400);
  assert.equal((await voice(post('speak', '{"text":"hello","voiceId":"unknown"}'))).status, 400);
  assert.equal(calls.length, 0);
  for (const id of [null, ...cloudVoices.map(item => item.id)]) {
    const response = await voice(post('speak', JSON.stringify({ text: 'hello', voiceId: id })));
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    assert.equal(await response.text(), 'audio');
    assert.match(calls.at(-1)[0], new RegExp(`/${id ?? defaultCloudVoiceId}/stream\\?enable_logging=false$`));
    assert.equal(JSON.parse(calls.at(-1)[1]).model_id, 'eleven_flash_v2_5');
  }
  const transcription = await voice(post(
    'transcribe?keyterms=hey+spotr&keyterms=bench+press&keyterms=eight&keyterms=eight&keyterms=%5Bbad%5D',
    Buffer.from('wav'), 'audio/wav',
  ));
  assert.deepEqual(await transcription.json(), { text: 'eight reps', words: [] });
  assert.equal(calls.at(-1)[1].get('model_id'), 'scribe_v2');
  assert.deepEqual(calls.at(-1)[1].getAll('keyterms'), ['hey spotr', 'bench press', 'eight']);
  assert.equal(await calls.at(-1)[1].get('file').text(), 'wav');
  assert.deepEqual(await (await voice(post('realtime-token'))).json(), { token: 'ephemeral', zeroRetention: true });
  assert.match(calls.at(-1)[0], /realtime_scribe\?max_session_duration_seconds=300$/);
});

test('production usage cap fails closed before calling ElevenLabs', async () => {
  for (const [quota, expected] of [[Response.json({ result: 0 }), 429], [new Response(null, { status: 500 }), 503]]) {
    const voice = handler(url => {
      assert.equal(url, redisUrl);
      return quota;
    });
    const response = await voice(post('realtime-token'));
    assert.equal(response.status, expected);
    if (expected === 429) assert.equal(response.headers.get('retry-after'), '86400');
  }
});
