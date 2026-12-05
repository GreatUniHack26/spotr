import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { EVENT_SCHEMA_VERSION } from '@spotr/domain';

const require = createRequire(import.meta.url);

test('mobile resolves the shared domain and its native development client', () => {
  assert.equal(typeof EVENT_SCHEMA_VERSION, 'number');
  assert.ok(require.resolve('expo-dev-client'));
});

test('iOS targets the registered TestFlight app without changing the Android package', () => {
  const config = require('../app.json').expo;
  const { submit } = require('../eas.json');
  assert.equal(config.ios.bundleIdentifier, 'com.sportter.com');
  assert.equal(submit.testflight.ios.ascAppId, '6843320025');
  assert.equal(config.android.package, 'com.avalanchetech.spotr');
});
