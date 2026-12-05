import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cloudVoices, defaultCloudVoiceId } from '@spotr/domain';

const server = fileURLToPath(new URL('../scripts/serve-pwa.mjs', import.meta.url));

async function withProxy(key, run, options = {}) {
  const child = spawn(process.execPath, [...(options.args ?? []), server], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', ELEVENLABS_API_KEY: key, ELEVENLABS_ZERO_RETENTION: '',
      VOICE_TESTER_TOKEN: 'example-test-token-no-network', ELEVENLABS_VOICE_ID: '', ...options.env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = once(child, 'close');
  const output = createInterface({ input: child.stdout });
  try {
    const [line] = await once(output, 'line', { signal: AbortSignal.timeout(5000) });
    const origin = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(origin);
    await run(origin);
  } finally {
    output.close();
    child.kill();
    await closed;
  }
}

test('unconfigured voice requests report readiness without forwarding audio', async () => {
  await withProxy('', async origin => {
    for (const [method, route] of [['GET', 'status'], ['POST', 'transcribe'], ['POST', 'speak']]) {
      const response = await fetch(`${origin}/voice/${route}`, { method });
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { status: 'not-configured' });
    }
  });
});

test('configured voice requests still need authorization', async () => {
  await withProxy('not-a-real-provider-key', async origin => {
    const response = await fetch(`${origin}/voice/status`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ready' });
    assert.equal((await fetch(`${origin}/voice/transcribe`, { method: 'POST' })).status, 401);
  });
});

test('same-origin production adapter preserves the Scribe keyterms query', async () => {
  const stub = `globalThis.fetch = async (url, { body }) => url === 'https://redis.example.test'
    ? Response.json({ result: 1 })
    : Response.json({ keyterms: body.getAll('keyterms'), audio: await body.get('file').text() })`;
  await withProxy('not-a-real-provider-key', async origin => {
    const response = await fetch(`${origin}/api/voice/transcribe?keyterms=bench+press&keyterms=eight`, {
      method: 'POST', body: 'test audio',
      headers: { 'X-Spotr-Device-Id': '26cfcee2-7ad3-49da-84a1-23b08f320fa3', 'Content-Type': 'audio/wav' },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { keyterms: ['bench press', 'eight'], audio: 'test audio' });
  }, { args: ['--import', `data:text/javascript,${encodeURIComponent(stub)}`],
    env: { VOICE_REDIS_REST_URL: 'https://redis.example.test', VOICE_REDIS_REST_TOKEN: 'test-redis-token' } });
});

test('only requests forwarded to the provider count toward the shared tester cap', async () => {
  const stub = 'globalThis.fetch = async () => new Response("{}")';
  await withProxy('not-a-real-provider-key', async origin => {
    const headers = { Authorization: 'Bearer example-test-token-no-network', 'Content-Type': 'audio/wav' };
    const transcribe = body => fetch(`${origin}/voice/transcribe`, { method: 'POST', headers, body });
    assert.equal((await transcribe('')).status, 400);
    assert.equal((await transcribe('test data')).status, 200);
    const response = await fetch(`${origin}/voice/speak`, { method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'test' }) });
    assert.equal(response.status, 429);
    assert.ok(Number(response.headers.get('Retry-After')) > 0);
  }, { args: ['--import', `data:text/javascript,${encodeURIComponent(stub)}`],
    env: { VOICE_TESTER_DAILY_LIMIT: '1', ELEVENLABS_VOICE_ID: 'test-voice' } });
});

test('provider logging is off by default and enabled only by an explicit false zero-retention setting', async () => {
  const stub = 'globalThis.fetch = async url => new Response(new URL(url).searchParams.get("enable_logging"))';
  const args = ['--import', `data:text/javascript,${encodeURIComponent(stub)}`];
  for (const [setting, logging] of [['', 'false'], ['true', 'false'], ['false', 'true']]) {
    await withProxy('not-a-real-provider-key', async origin => {
      for (const [route, contentType, body] of [
        ['transcribe', 'audio/wav', 'test data'],
        ['speak', 'application/json', '{"text":"test"}'],
      ]) {
        const response = await fetch(`${origin}/voice/${route}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer example-test-token-no-network', 'Content-Type': contentType },
          body,
        });
        assert.equal(response.status, 200);
        assert.equal(await response.text(), logging);
      }
    }, { args, env: { ELEVENLABS_ZERO_RETENTION: setting, ELEVENLABS_VOICE_ID: 'test-voice', VOICE_TESTER_DAILY_LIMIT: '100' } });
  }
});

test('synthesis defaults to Jessica and forwards only allowlisted voice selections', async () => {
  const stub = 'globalThis.fetch = async (url, { body }) => Response.json({ path: new URL(url).pathname, model: JSON.parse(body).model_id })';
  await withProxy('not-a-real-provider-key', async origin => {
    async function speak(voiceId) {
      return fetch(`${origin}/voice/speak`, {
        method: 'POST',
        headers: { Authorization: 'Bearer example-test-token-no-network', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Nice work.', voiceId }),
      });
    }
    assert.equal((await speak('not-allowed')).status, 400);
    for (const voiceId of [undefined, ...cloudVoices.map(voice => voice.id)]) {
      const response = await speak(voiceId);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        path: `/v1/text-to-speech/${voiceId ?? defaultCloudVoiceId}/stream`, model: 'eleven_flash_v2_5',
      });
    }
  }, { args: ['--import', `data:text/javascript,${encodeURIComponent(stub)}`] });
});

test('minting requires tester authorization, returns one scoped token, and shares the provider cap', async () => {
  const stub = 'globalThis.fetch = async url => new URL(url).pathname.endsWith("/realtime_scribe") && ' +
    'new URL(url).searchParams.get("max_session_duration_seconds") === "300" ? Response.json({token:"provider-token"}) : new Response(null,{status:404})';
  const args = ['--import', `data:text/javascript,${encodeURIComponent(stub)}`];
  await withProxy('not-a-real-provider-key', async origin => {
    const url = `${origin}/voice/realtime-token`;
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    const options = { method: 'POST', headers: { Authorization: 'Bearer example-test-token-no-network' } };
    const response = await fetch(url, options);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { token: 'provider-token', zeroRetention: false });
    assert.equal((await fetch(url, options)).status, 429);
  }, { args, env: { VOICE_TESTER_DAILY_LIMIT: '1', ELEVENLABS_ZERO_RETENTION: 'false' } });
});
