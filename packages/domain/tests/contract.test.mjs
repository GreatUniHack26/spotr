import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { EVENT_SCHEMA_VERSION } from '@spotr/domain';

test('workspace export matches the published command and control contracts', async () => {
  const contract = JSON.parse(await readFile(new URL('../../../database/contracts/event-v1.schema.json', import.meta.url), 'utf8'));
  for (const envelope of contract.oneOf) {
    const schema = envelope.$ref
      ? contract.$defs[envelope.$ref.split('/').at(-1)]
      : envelope;
    assert.equal(schema.properties.schema_version.const, EVENT_SCHEMA_VERSION);
  }
});
