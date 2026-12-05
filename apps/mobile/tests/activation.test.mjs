import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redeemActivationKey } from '../src/ui/activation.ts';

const origin = 'https://spotr.example';
const key = 'SPOTR-ABCD-2345-WXYZ';

test('activation posts only the normalized key to the configured API', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  assert.equal(await redeemActivationKey(origin, ` ${key.toLowerCase()} `), null);
  const [[endpoint, request]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(endpoint, `${origin}/api/activation/redeem`);
  assert.equal(request.method, 'POST');
  assert.deepEqual(JSON.parse(request.body), { key });
});

test('invalid input and an insecure or missing build URL never make a request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch');
  assert.match(await redeemActivationKey(origin, 'bad key'), /Enter the activation key/);
  assert.match(await redeemActivationKey(undefined, key), /isn’t configured/);
  assert.match(await redeemActivationKey('http://spotr.example', key), /isn’t configured/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('invalid, throttled, unavailable, and offline cases do not activate the device', async t => {
  const fetch = t.mock.method(globalThis, 'fetch');
  fetch.mock.mockImplementation(async () => Response.json({ ok: false }, { status: 404 }));
  assert.match(await redeemActivationKey(origin, key), /invalid or has already been used/);
  fetch.mock.mockImplementation(async () => Response.json({ ok: false }, { status: 429 }));
  assert.match(await redeemActivationKey(origin, key), /Too many attempts/);
  fetch.mock.mockImplementation(async () => Response.json({ ok: false }));
  assert.match(await redeemActivationKey(origin, key), /temporarily unavailable/);
  fetch.mock.mockImplementation(async () => { throw new Error('network'); });
  assert.match(await redeemActivationKey(origin, key), /Check your connection/);
});
