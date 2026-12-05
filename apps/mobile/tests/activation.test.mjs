import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createActivationDeviceIdLoader, redeemActivationKey } from '../src/ui/activation.ts';

const origin = 'https://spotr.example';
const key = 'SPOTR-ABCD-2345-WXYZ';
const deviceId = '67c9fa58-43d5-44ac-aed2-7057181d2138';
const getDeviceId = async () => deviceId;

test('activation posts the normalized key and device ID to the configured API', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  assert.equal(await redeemActivationKey(origin, ` ${key.toLowerCase()} `, getDeviceId), null);
  const [[endpoint, request]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(endpoint, `${origin}/api/activation/redeem`);
  assert.equal(request.method, 'POST');
  assert.deepEqual(JSON.parse(request.body), { key, deviceId });
});

test('invalid input and an insecure or missing build URL never make a request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch');
  assert.match(await redeemActivationKey(origin, 'bad key', getDeviceId), /Enter the activation key/);
  assert.match(await redeemActivationKey(origin, 'SPOTR-123', getDeviceId), /Keys look like SPOTR-XXXX-XXXX-XXXX\./);
  assert.match(await redeemActivationKey(undefined, key, getDeviceId), /isn’t configured/);
  assert.match(await redeemActivationKey('http://spotr.example', key, getDeviceId), /isn’t configured/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('invalid, throttled, unavailable, and offline cases do not activate the device', async t => {
  const fetch = t.mock.method(globalThis, 'fetch');
  fetch.mock.mockImplementation(async () => Response.json({ ok: false }, { status: 404 }));
  assert.match(await redeemActivationKey(origin, key, getDeviceId), /invalid or has already been used/);
  fetch.mock.mockImplementation(async () => Response.json({ ok: false }, { status: 429 }));
  assert.match(await redeemActivationKey(origin, key, getDeviceId), /Too many attempts/);
  fetch.mock.mockImplementation(async () => Response.json({ ok: false }));
  assert.match(await redeemActivationKey(origin, key, getDeviceId), /temporarily unavailable/);
  fetch.mock.mockImplementation(async () => { throw new Error('network'); });
  assert.match(await redeemActivationKey(origin, key, getDeviceId), /Check your connection/);
});

test('redemption waits for the ID to be saved and reuses it after a lost response and app restart', async t => {
  const events = [];
  const saved = new Map();
  let storageAvailable = false;
  const storage = {
    getItem: async name => saved.get(name) ?? null,
    setItem: async (name, value) => {
      if (!storageAvailable) throw new Error('storage failed');
      saved.set(name, value);
      events.push(['save', value]);
    },
  };
  let boundId;
  const fetch = t.mock.method(globalThis, 'fetch', async (_, request) => {
    const { deviceId: submitted } = JSON.parse(request.body);
    events.push(['redeem', submitted]);
    if (!boundId) {
      boundId = submitted;
      throw new Error('lost response');
    }
    return Response.json({ ok: submitted === boundId }, { status: submitted === boundId ? 200 : 404 });
  });
  const loader = createActivationDeviceIdLoader(storage, () => deviceId);
  assert.match(await redeemActivationKey(origin, key, loader), /Couldn’t save activation information/);
  assert.equal(fetch.mock.callCount(), 0);

  storageAvailable = true;
  assert.match(await redeemActivationKey(origin, key, loader), /Check your connection/);
  const restarted = createActivationDeviceIdLoader(storage, () => 'another-id');
  assert.equal(await redeemActivationKey(origin, key, restarted), null);
  assert.deepEqual(events, [['save', deviceId], ['redeem', deviceId], ['redeem', deviceId]]);
});
