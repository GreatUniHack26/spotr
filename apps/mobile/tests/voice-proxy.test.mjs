import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../scripts/serve-pwa.mjs', import.meta.url));

async function withProxy(key, run) {
  const child = spawn(process.execPath, [server], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', ELEVENLABS_API_KEY: key,
      VOICE_TESTER_TOKEN: 'example-test-token-no-network', ELEVENLABS_VOICE_ID: '' },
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
