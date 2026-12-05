import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activationEmail, createMailer, deliverActivationKey } from '../src/server/email.ts';

const KEY = 'SPOTR-ABCD-EFGH-JKMN';

test('activation email carries the key in text and HTML', () => {
  const { subject, text, html } = activationEmail(KEY);
  assert.equal(subject, 'Your Spotr activation key');
  assert.ok(text.includes(KEY));
  assert.ok(html.includes(KEY));
  assert.ok(text.includes('send the install link'));
  assert.ok(!html.includes('TestFlight'));
});

test('TestFlight link is included only when it is https', () => {
  assert.ok(activationEmail(KEY, 'https://testflight.apple.com/join/abc').html.includes('https://testflight.apple.com/join/abc'));
  assert.ok(!activationEmail(KEY, 'javascript:alert(1)').html.includes('javascript:'));
  assert.ok(activationEmail(KEY, 'https://x.test/?a="><b>').html.includes('&quot;&gt;&lt;b&gt;'));
});

test('mailer posts one email to Resend with the key', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response('{}', { status: 200 });
  };
  const m = createMailer({ apiKey: 're_test', from: 'Spotr <hello@spotr.test>', fetchImpl });
  assert.equal(m.configured, true);
  await m.sendActivationKey('lifter@example.com', KEY);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.to, ['lifter@example.com']);
  assert.equal(body.from, 'Spotr <hello@spotr.test>');
  assert.ok(body.text.includes(KEY));
});

test('delivery reports failure instead of throwing, and needs both settings', async () => {
  assert.equal(createMailer({ apiKey: 're_test' }).configured, false);
  const failing = createMailer({
    apiKey: 're_test',
    from: 'Spotr <hello@spotr.test>',
    fetchImpl: async () => new Response('nope', { status: 422 }),
  });
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal(await deliverActivationKey('lifter@example.com', KEY, failing), false);
  } finally {
    console.error = quiet;
  }
  const unconfigured = createMailer({});
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await deliverActivationKey('lifter@example.com', KEY, unconfigured), false);
  } finally {
    console.warn = warn;
  }
});
