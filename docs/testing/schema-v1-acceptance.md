# Schema v1 acceptance review

Reviewed on 17 November 2026 for [#18](https://github.com/AvalancheTech/spotr/issues/18).
Accept the amended initial SQLite/Postgres migrations and the existing event/voice
contracts as the first **schema v1** baseline when this review is merged. No wire
contract shape or version changed. Initial migration files were amended before
acceptance; this is not an upgrade script for databases made from the earlier draft.

## Scope and decision

The baseline supports the [MVP acceptance contract](../product/mvp-acceptance.md):
local immutable workout/routine commands, strength/cardio/custom measurements,
snapshots, supersets, timers, corrections/undo/restore, read-only sharing and private
opt-in speech contributions. Runtime listening state is deliberately not replicated.
Basic history chat needs no separate authoritative workout schema.

Speech-improvement exports are deferred. Existing export tables/guards remain as
compatible dormant structures, with regression coverage of their privacy outbox;
this does not accept an export service or require its delivery for the MVP.

## Findings resolved before acceptance

| Finding | Resolution and regression evidence |
| --- | --- |
| SQLite rejected `{ }` for undo/restore although it is the same empty JSON object accepted by the contract and Postgres | Check for JSON members instead of comparing serialized text; accept whitespace and still reject nonempty control payloads |
| SQLite's INTEGER affinity accepted fractional sequence/Lamport clocks | Require integer storage as well as the existing JavaScript-safe positive range |
| Postgres accepted voice samples whose metadata/audio deadlines had already expired | Reject expired deadlines on insert/update; keep the 90-day/12-month ceilings |
| Changing a sample's capture time could restart its retention clock | Make sample ID, owner, consent ID and capture time immutable; legitimate metadata review and audio removal remain supported |
| A completed deletion job could suppress a later request for the same object key | Reset the request timestamp and completion state on conflict for sample deletion, export invalidation and export deletion |

The original 55 checks passed before changes. Focused regressions reproduced the
five defects against the original baseline before fixes were applied. Subsequent
coverage also checks all three outbox paths and audio removal preserving metadata.

## Verification

- Python 3.13.15, SQLite 3.53.1, PostgreSQL 17.6, locked API development dependencies.
- PostgreSQL was a newly initialized disposable cluster bound to loopback on port
  55439, separate from existing databases. Every run created/dropped a random schema
  and a non-login runtime test role. Every SQLite test applied the migration to a
  fresh in-memory database with foreign keys enabled.
- `SPOTR_TEST_PGURL=<disposable-local-database> pnpm test`: **76 schema/contract checks
  passed, zero skipped**, plus both workspace tests and the API health test passed.
- `pnpm lint`, `pnpm typecheck`, local Markdown link checks and `git diff --check`
  passed. No native build was rerun for SQL, tests and documentation changes.

Access/transaction coverage includes owner append, rejected foreign reads/writes,
read-only shared event history, revoked-share denial, missing identity, immutable
history, denial of runtime share/consent writes and service-only data reads, pooled
transaction identity reset, and atomic rollback of account/sample erasure and outbox
requests. Retention/consent coverage includes withdrawn consent, expired samples,
raw-versus-metadata grants, retention ceilings, immutable grants/capture identity,
audio removal, account erasure and repeat deletion requests. Contract tests verify
schema definitions, example/snapshot/cardio commands, undo/restore, strict unknown
fields/operations/versions and safe clocks.

RLS is exercised under a non-owner role granted broad table DML in the disposable
schema so missing policies cannot be hidden by narrow test grants. Production roles
must still receive only the grants they need. Table-owner/service operations are
separate from runtime access; no new login roles or deployed database are created.
See [Postgres RLS semantics](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)
for owner bypass and default denial when no policy exists.

## Accepted boundaries and later gates

- SQL validates envelopes, ownership, uniqueness, immutability and undo targets.
  Full JSON validation, finite numbers/units/ranges, domain references, stream-kind
  rules, correction lineage, size limits and atomic projection updates remain in
  #27–#35 and #42. Shape checks are not the domain engine.
- Authentication, device revocation and identical-event retry success are trusted
  ingest/store responsibilities. SQL rejects duplicate IDs; the repository must
  compare existing content and return success only for an identical retry. The
  database does not itself authenticate a device or validate voice metadata JSON.
- Runtime connections must use verified, transaction-local `app.user_id`, a controlled
  search path and a non-owner/non-BYPASSRLS role. Never expose these DB credentials
  to clients. Deployed grants and migrations remain #38/#39 work.
- Consent withdrawal and account erasure enqueue object deletion; no external file
  deletion has been tested or implemented here. Workers in #64–#66 must serialize
  job completion against new requests, never reuse object keys for new content,
  recheck authorization, and implement expiry/deletion retries and storage cleanup.
- Shared recipients see complete history, including earlier notes/corrections.
  Revocation blocks future reads, not guaranteed deletion of downloaded copies.
  Online shared views and revocation handling remain #61/#62.
- Privacy notices, provider processing terms, device cache erasure and backup erasure
  remain separate reviews. This is database acceptance, not legal or release approval.
- CI enforcement remains #17; these checks were executed locally. Preserve the
  accepted files and use reviewed incremental migrations/contract versions for
  subsequent changes. Discard/recreate any disposable databases based on the draft.

## Accepted artifact fingerprints

SHA-256 values pin the exact reviewed migration/contract inputs. The implementation
PR and merge commits provide the complete source/test review revision.

```text
9383ec7a8f9969d2bba161871b8f89c40e728923045f034b3d374a2fe93aa962  database/sqlite/001_initial.sql
47ba57de0d7effd0e360c0c78601aae1539ad57d3128f492618f5ee90bcb093a  database/postgres/001_initial.sql
61e48bc5d371adad0e782f4a45da97cc588cf360fab699f44ee2917951589136  database/contracts/event-v1.schema.json
a3946838fd6240be00237eb9842961e31e0fc3ee7e86c6524264845196b70789  database/contracts/voice-metadata-v1.schema.json
82e00c413258af6ee1ed25ebaccad8c0b10537c24c844184292e3b6921cce86c  database/contracts/example-set-command.json
```
