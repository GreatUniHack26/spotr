import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { EVENT_SCHEMA_VERSION } from '@spotr/domain';

const require = createRequire(import.meta.url);

test('mobile resolves the shared domain and its native development client', () => {
  assert.equal(typeof EVENT_SCHEMA_VERSION, 'number');
  assert.ok(require.resolve('expo-dev-client'));
  const config = require('../app.json').expo;
  assert.equal(config.ios.bundleIdentifier, config.android.package);
});
