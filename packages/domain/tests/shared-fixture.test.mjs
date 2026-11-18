import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { EVENT_SCHEMA_VERSION } from '@spotr/domain';

// Shared fixture (issue #17): database/contracts/example-set-command.json is also run
// through the full JSON Schema by the Python suite (tests/test_schema.py). This checks
// the same file against the command envelope's shape. Strict runtime codecs and
// cross-language valid/invalid fixtures belong to #27 and #28, not here.
const contracts = new URL('../../../database/contracts/', import.meta.url);
const readJson = async (name) => JSON.parse(await readFile(new URL(name, contracts), 'utf8'));

test('shared example command matches the published command envelope', async () => {
  const contract = await readJson('event-v1.schema.json');
  const fixture = await readJson('example-set-command.json');
  const envelope = contract.oneOf.find((e) => e.properties?.event_type?.const === 'command');
  assert.ok(envelope, 'command envelope not found in event-v1 schema');
  for (const key of envelope.required) assert.ok(key in fixture, `fixture is missing ${key}`);
  for (const key of Object.keys(fixture)) assert.ok(key in envelope.properties, `unexpected ${key}`);
  assert.equal(fixture.event_type, 'command');
  assert.equal(fixture.schema_version, EVENT_SCHEMA_VERSION);
});
