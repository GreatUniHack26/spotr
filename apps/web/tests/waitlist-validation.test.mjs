import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateSignup } from '../src/lib/waitlist-validation.ts';

test('accepts and normalises a valid email', () => {
  const r = validateSignup({ email: '  Lifter@Example.COM ', platform: 'ios' });
  assert.deepEqual(r, { ok: true, entry: { email: 'lifter@example.com', platform: 'ios' } });
});

test('platform is optional', () => {
  const r = validateSignup({ email: 'a@b.co' });
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.entry.platform, null);
});

test('rejects bad emails and unknown platforms', () => {
  assert.equal(validateSignup({ email: 'nope' }).ok, false);
  assert.equal(validateSignup({ email: `${'a'.repeat(250)}@b.co` }).ok, false);
  assert.equal(validateSignup({ email: 'a@b.co', platform: 'windows-phone' }).ok, false);
  assert.equal(validateSignup(null).ok, false);
});

test('flags honeypot submissions as bots', () => {
  const r = validateSignup({ email: 'a@b.co', company: 'Acme' });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.bot, true);
});
