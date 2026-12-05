import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createActivationStore, generateActivationKey, hashActivationKey } from '../src/server/activation.ts';

test('generates human-typable random keys and hashes the canonical form', () => {
  const keys = Array.from({ length: 32 }, generateActivationKey);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) assert.match(key, /^SPOTR(?:-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}){3}$/);
  const expected = createHash('sha256').update(keys[0]).digest('hex');
  assert.equal(hashActivationKey(`  ${keys[0].toLowerCase()}  `), expected);
  assert.equal(hashActivationKey('SPOTR-0000-1111-OOOO'), null);
  assert.equal(hashActivationKey(null), null);
});

test('local signup and redemption are single-use even across store instances', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-activation-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const developmentPath = join(directory, 'waitlist.json');
  const a = createActivationStore({ developmentPath });
  const b = createActivationStore({ developmentPath });
  const email = 'tester@example.com';
  const issued = await Promise.all([
    a.signup({ email, platform: 'ios' }, null),
    b.signup({ email: email.toUpperCase(), platform: 'ios' }, null),
  ]);
  const keys = issued.filter(Boolean);
  assert.equal(keys.length, 1);
  const [key] = keys;
  assert.equal(await a.redeem(generateActivationKey(), null), false);
  const redeemed = await Promise.all([a.redeem(key, 'a'), b.redeem(key.toLowerCase(), 'b')]);
  assert.equal(redeemed.filter(Boolean).length, 1);
  assert.equal(await a.signup({ email, platform: 'ios' }, null), null);
  assert.equal(await b.redeem(key, null), false);
  const saved = await readFile(developmentPath, 'utf8');
  assert.equal(saved.includes(key), false);
  const { waitlist, activationKeys } = JSON.parse(saved);
  assert.equal(waitlist.length, 1);
  assert.equal(activationKeys.length, 1);
  assert.equal(activationKeys[0].key_hash, hashActivationKey(key));
  assert.equal(activationKeys[0].redeemed_device_id, redeemed[0] ? 'a' : 'b');
  assert.ok(activationKeys[0].redeemed_at);
  assert.deepEqual(await b.listSignups('ios'), [{ email, platform: 'ios', created_at: waitlist[0].created_at }]);

  const deviceId = redeemed[0] ? 'a' : 'b';
  assert.equal(await createActivationStore({ developmentPath }).redeem(key, deviceId), true);
  assert.equal(await a.redeem(key, redeemed[0] ? 'b' : 'a'), false);
  assert.equal(await readFile(developmentPath, 'utf8'), saved);

  const legacyKey = await a.signup({ email: 'legacy@example.com', platform: 'ios' }, null);
  assert.equal(await a.redeem(legacyKey, null), true);
  assert.equal(await b.redeem(legacyKey, null), false);
  assert.equal(await b.redeem(legacyKey, deviceId), false);
});

test('Supabase signup and redeem use single RPCs that send only the key hash', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(true));
  const origin = 'https://database.example';
  const store = createActivationStore({ supabaseUrl: origin, serviceRoleKey: 'fixture' });
  const key = await store.signup({ email: 'tester@example.com', platform: 'ios' }, null);
  const hash = hashActivationKey(key);
  assert.ok(hash);
  assert.equal(await store.redeem(key, null), true);
  const [[signupUrl, signupRequest], [redeemUrl, redeemRequest]] = request.mock.calls.map(call => call.arguments);
  assert.equal(signupUrl, `${origin}/rest/v1/rpc/signup_for_activation`);
  assert.deepEqual(JSON.parse(signupRequest.body), {
    signup_email: 'tester@example.com',
    signup_platform: 'ios',
    signup_user_agent: null,
    activation_hash: hash,
  });
  assert.equal(redeemUrl, `${origin}/rest/v1/rpc/redeem_activation`);
  assert.deepEqual(JSON.parse(redeemRequest.body), { activation_hash: hash, device_id: null });
});

test('reissue replaces an unredeemed key, revokes the old one, and refuses used keys', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spotr-reissue-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createActivationStore({ developmentPath: join(directory, 'waitlist.json') });

  assert.equal(await store.reissue('nobody@example.com'), null);

  const first = await store.signup({ email: 'lifter@example.com', platform: 'ios' }, null);
  const second = await store.reissue('  LIFTER@example.com ');
  assert.ok(second);
  assert.notEqual(second, first);
  assert.equal(await store.redeem(first, 'phone'), false);
  assert.equal(await store.redeem(second, 'phone'), true);
  assert.equal(await store.reissue('lifter@example.com'), null);
});

test('Supabase reissue sends only the new key hash', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(true));
  const store = createActivationStore({ supabaseUrl: 'https://database.example', serviceRoleKey: 'fixture' });
  const key = await store.reissue('Lifter@Example.com');
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://database.example/rest/v1/rpc/reissue_activation');
  assert.deepEqual(JSON.parse(init.body), { signup_email: 'lifter@example.com', activation_hash: hashActivationKey(key) });
  assert.equal(init.body.includes(key), false);
});
