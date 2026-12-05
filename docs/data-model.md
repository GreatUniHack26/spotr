# Spotr data model v1

This is the foundation for the shared TypeScript domain models, Python dataclasses,
`WorkoutStore`, and the later sync implementation. It implements the agreed scope
from the supplied Spotr plan and the follow-up decisions. It does not select an
STT, auth, or sync vendor.

The first accepted database baseline is **schema v1**, comprising the amended
`001_initial.sql` migrations and unchanged event/voice JSON contracts at version 1.
See the [schema acceptance review](testing/schema-v1-acceptance.md) for fixes,
verification, artifact fingerprints and limits. This accepts database foundations;
application validation, replay, deployed roles and external deletion workers remain
separate implementation gates.

## Decisions

- The MVP is a React Native app for iOS and Android. This supersedes the supplied
  plan's PWA-first direction. Domain models remain shared TypeScript with a FastAPI
  backend and native SQLite storage.
- Starting a workout automatically starts hands-free listening after the required
  microphone/recognition permissions. Listening continues with the screen locked
  or the app in the background; users can pause/resume, and workout end, explicit
  stop or sign-out releases the microphone. Process termination and OS audio
  interruptions require honest paused/error state and safe recovery, not a claim
  of uninterrupted capture. Native audio/STT feasibility on both platforms is an
  early MVP gate in the issue draft.
- SQLite is the local workout source of truth; Postgres receives the same events.
- A user owns workouts and routines. Multiple devices can record offline.
- Strength, cardio, mobility, and custom exercises use optional numeric measurements.
- Exercise blocks can repeat within a workout/routine. Supersets and circuits group
  blocks; each block and each set has its own ID and position.
- Sets support targets, actual measurements, warm-up/working/failure/drop-set types,
  notes, and a review state. Free-text notes remain in the event model for compatibility
  and are deferred at the MVP entry points. A cardio interval is also a set; a continuous run can
  be one set. Bodyweight sets need no external weight; assistance is a separate
  positive measurement, not negative weight.
- Weight means combined external weight: two 20 kg dumbbells are recorded as 40 kg.
  The logging UI must explain this. Bodyweight is not implicitly added.
- Users choose kg/lb and km/miles and can create custom exercises and measurements.
- Routines contain targets and groupings. Starting a workout copies a frozen routine
  snapshot and creates independent blocks and sets with new IDs.
- Corrections, undo, and restore append events. Existing workout events never change.
- Sharing is read-only, to selected existing users. No public links, teams or coaches.
- Voice contribution is optional and server-controlled, separate from workout data.
  Continuous listening uses bounded in-memory audio for recognition; persisting
  metadata or command clips requires the corresponding contribution opt-in.
  It does not authorize a continuous ambient recording or full-workout upload.

Listening state belongs to the native runtime and current installation, not the
replicated workout event history. Opening the same workout on another device must
not remotely activate its microphone. Pause/resume of listening is separate from
workout status. Persist accepted commands through the serialized store even when
the React Native UI is suspended; discard late recognition callbacks after the
session ends. The native build, background service/audio session, speech activity
detection, command segmentation and interruption recovery are implementation work,
not capabilities supplied by these SQL migrations.

## Storage map

| Table | Purpose | Where |
| --- | --- | --- |
| `users` | Internal user identity, independent of auth provider | Both |
| `devices` | Owned installation identity and revocation | Both |
| `user_preferences` | Display units and other replaceable preferences | Both |
| `exercise_sources` | Dataset version, source and licence provenance | Both |
| `exercises` | Global catalogue and user-created exercises | Both |
| `exercise_aliases` | Global and personal names for parsing | Both |
| `measurement_definitions` | Global and custom quantities, units and limits | Both |
| `exercise_measurements` | Default measurement fields for an exercise | Both |
| `streams` | Workout/routine identity and immutable owner | Both |
| `events` | Ordered, immutable domain commands and undo/restore | Both |
| `auth_identities` | Maps provider issuer + subject to user | Postgres only |
| `stream_shares` | Recipient grants and revocation | Postgres only |
| `voice_consents` | Versioned, explicit STT improvement permission | Postgres only |
| `voice_samples` | Opted-in metadata and private audio object references | Postgres only |
| `training_exports` / `training_export_samples` | Dataset provenance and invalidation | Postgres only |
| `audio_deletion_jobs` | Durable outbox for deleting audio/dataset files | Postgres only |

```mermaid
erDiagram
    USERS ||--o{ DEVICES : owns
    USERS ||--o{ STREAMS : owns
    STREAMS ||--o{ EVENTS : contains
    DEVICES ||--o{ EVENTS : authors
    STREAMS ||--o{ STREAM_SHARES : grants
    USERS ||--o{ VOICE_CONSENTS : grants
    VOICE_CONSENTS ||--o{ VOICE_SAMPLES : permits
    VOICE_SAMPLES ||--o{ TRAINING_EXPORT_SAMPLES : contributes
    TRAINING_EXPORTS ||--o{ TRAINING_EXPORT_SAMPLES : contains
    EXERCISES ||--o{ EXERCISE_ALIASES : names
    EXERCISES ||--o{ EXERCISE_MEASUREMENTS : uses
    MEASUREMENT_DEFINITIONS ||--o{ EXERCISE_MEASUREMENTS : defines
```

Workouts, blocks, groups, sets and timers are typed event payloads, rather than a
second authoritative set of mutable SQL tables. Their exact shapes are in
`database/contracts/event-v1.schema.json`. Build disposable query projections for
current workout/history later, when `WorkoutStore` is implemented. Never sync those
projections as authoritative writes. Catalogue and preference rows are ordinary
mutable reference data; the append-only rule applies to workout/routine history.

## Event contract and replay

One accepted user command is one event. Its `operations` array is atomic: a voice
command that logs multiple sets or creates a superset must apply all operations or
none. UUIDs are created on the device before going offline. A retry uses the same
UUID and identical content; a mismatching duplicate is an error, not an overwrite.

Each device persists an increasing `device_sequence` across all streams. The
Lamport clock advances above the greatest value observed before each new event.
Both numbers fit JavaScript's safe integer range. A replacement installation gets
a new device UUID; never reset a sequence for an existing device.

Replay order is `(lamport, device_id, device_sequence, id)` ascending. UUID ordering
uses lowercase canonical strings (equivalent to Postgres UUID byte order). Wall
clock `occurred_at` is for display, never conflict resolution. Fetch dependencies
before applying undo/restore; a target must already exist in the same stream, be a
command, and have a smaller Lamport clock.

1. For each command, find its latest undo/restore event in replay order. No toggle
   means enabled; undo disables it; restore enables it. Toggles target the original
   command, not other toggles. "Undo" selects the last enabled command in the active
   workout, across devices, as seen locally. It reverses the whole command.
2. Replay enabled commands in order. `*.put` replaces one complete entity by its ID.
   Different set IDs both survive offline merging. The later `put` for the same ID
   determines its current state; preserve previous commands in history.
3. `set.put.corrects_event_id`, when present, identifies an earlier command that
   wrote that same set. It is lineage, not a toggle. Undoing a correction exposes
   the previous enabled version; restoring it reapplies it.
4. Equal positions are allowed after offline edits; sort by `(position, entity_id)`.
   Moving an item appends a new complete `put`. Position gaps are valid.
5. `entity.remove` hides that entity. A removed/missing block hides its sets and
   timers, a removed group leaves its blocks visible but ungrouped. A later `put`
   can restore the entity. Missing/disabled creation hides the stream contents;
   retain dependent events so restoring creation can recover them.
6. `stream.archive` and `stream.restore` implement reversible removal from normal
   history. Physical deletion is reserved for explicit privacy erasure.

Simultaneous edits of the same entity require review: the projector must expose
competing versions and mark the winner `check_me` until resolved by a new command.
V1 conservatively treats same-entity edits from different devices as potential
conflicts unless the later edit explicitly references the earlier set command.
There is no causal frontier in v1, so this can flag sequential edits too. This
trade-off avoids silently discarding a competing value. Event storage alone does
not implement merging, conflict UI or the offline sync spike.

`workout.create` and `routine.create` must match stream kind and occur once.
Workout updates specify the complete metadata object; group/block/set/timer puts
specify the complete entity. "Same again" creates a new set ID. "Add 5 kg" computes
and writes a new complete measurement set, referencing the previous set command;
no replay-dependent increment is stored. Timers store instants and durations,
not an update every second. Superset commands create multiple operations together.

## Routines and measurements

A routine uses the same groups, blocks and sets, with `status=planned`, empty actual
measurements and no performed timestamp. Its target measurements include desired
rest via the `rest` quantity. An exercise block's optional `restSeconds` sets the
automatic countdown after a set of that exercise; when absent, the app uses the
user's default (90 seconds initially). Starting a workout embeds `routine_snapshot` in its
creation command, then materialises copied groups/blocks/sets with fresh IDs in
that same command. Remap references consistently. The snapshot retains the
original routine IDs; `at_event_id` identifies the latest known event at capture,
not a globally complete revision. The embedded contents are authoritative for
provenance even if late events later change the routine projection.

Each measurement snapshots its definition ID, code, label, dimension, value and
entered unit. Historical labels and values survive catalogue edits. The registry
seeds 15 common strength/cardio quantities. Custom definitions have UUID identity;
code uniqueness is per owner, so reference the ID, not code alone. Only one value
per measurement ID is allowed in each targets/actual list.

The app validates units and ranges against accessible definitions. Reps and RIR
must be whole nonnegative counts; RPE is 0–10. Weight and assistance are separate.
Elapsed duration/rest and distance cannot be negative. Built-in unit conversions
are deterministic in shared code; retain entered values and units. Custom units
have no inferred conversion: compare only identical units until an explicit
conversion is defined. Archive definitions/exercises instead of hard-deleting
referenced catalogue data. Global catalogue writes and imports are server-only.
Customising a global exercise's measurement defaults means making a personal copy.

## Voice consent, retention and STT improvement

The [MVP privacy policy](privacy/data-inventory.md) enables only opt-in structured voice
metrics. The sample contracts below support future work. Keep both sample levels and
exports disabled for the MVP.

No consent row means no retained voice data. The two explicit choices both state
that contributions are used to evaluate and improve STT:

- `metadata`: transcript, recognizer/model version, locale, token confidence,
  latency, confirmation result and optionally a reviewed transcript.
- `raw`: the same metadata plus the audio recording.

Refusing either choice must leave workout logging usable. Don't put transcripts,
confidence tokens or raw object keys in shared workout events, application logs,
or generic preference JSON. Sets retain only the operational `review_state`.
The metadata shape is defined in `voice-metadata-v1.schema.json`.

The [MVP acceptance contract](product/mvp-acceptance.md) defers speech-improvement
exports. Existing export tables/guards remain dormant compatibility structures;
their presence does not require an export feature or permit dataset publication.
Basic history chat/general training suggestions are separate from contribution data.

Initial product policy: audio expires no later than 90 days after capture;
metadata expires no later than 12 calendar months after capture. Shorter periods
are allowed. These are chosen defaults, **not a universal industry standard**.
The database enforces the ceilings; changing them requires a migration plus
updated consent wording. Keep a versioned copy of each consent notice outside
the database. A new level/notice requires withdrawing the old grant and inserting
a new one in one transaction. Existing consent cannot be upgraded in place.
Sample ID, owner, consent ID and capture time are immutable after insertion, so an
update cannot restart the retention clock. Inserts/updates cannot retain an already
expired metadata or audio deadline. Expiry workers must clear expired audio fields
or delete expired metadata, rather than editing other fields on an expired sample.

Consent grants use server time. Samples require consent valid at capture and at
ingest. Before retaining audio locally, the app must know the user's current
choice. If consent is unavailable/uncertain, process audio in memory and discard
it. A stale offline client cannot authorize a server upload after withdrawal.
Server upload authorization must lock/recheck consent before accepting content;
never trust client identity, capture time or consent IDs without validation.

Audio bytes belong in private encrypted object storage, not SQL. Store opaque
object keys, a SHA-256 digest, content type and expiry. Do not use public URLs.
Retaining metadata or audio does not authorize sending it to an external STT/LLM
provider; cloud-processing consent/provider terms remain a separate product task.

Withdrawing consent deletes associated samples in the same SQL transaction. Delete
and audio-removal triggers enqueue external audio deletion and invalidate tracked
training exports. Deletion jobs deliberately have no user FK and survive account
erasure. A worker must delete objects idempotently, then mark jobs complete;
unfinished jobs must be retried. Training readers must recheck consent, sample
expiry and export invalidation before every read/use. Export creation must link
all contributing samples within one transaction before publishing its object.
Exports and completed deletion jobs must be purged by scheduled workers.
A new deletion request for an existing key resets its completion state. Workers must
lock/serialize job processing through completion, or condition completion on the
request revision, so an old attempt cannot mark a newer request complete. Object
keys must never be reused for new content; upload/deletion races remain a service
integration responsibility in #64–#66.

Expiry workers must remove expired audio references (enqueueing object deletion)
and delete expired metadata rows; stored timestamps do not schedule execution.
Account erasure must coordinate provider identity deletion, revoked sessions,
server stream deletion and client cache purging. Backups need a documented expiry
and erasure replay procedure. These workers and object storage are not built here.
A database deletion cannot undo training already performed: before a training
pipeline ships, document dataset/model lineage and withdrawal handling, including
whether retraining is needed. Do not promise automatic model unlearning.

Sources informing the policy (reviewed 2026-11-17):
[ICO: consent](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/consent/what-is-valid-consent/),
[ICO: AI governance and training consent](https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/artificial-intelligence/governance-and-accountability-in-ai/),
[ICO: fairness and proportionate retention](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/artificial-intelligence/guidance-on-ai-and-data-protection/how-do-we-ensure-fairness-in-ai/).

## Access and sharing

The server derives the internal user from the verified provider identity. In each
API transaction, set `app.user_id` using `set_config('app.user_id', verified_id,
true)` and use a non-owner role without `BYPASSRLS`. Never give clients database
credentials capable of setting this identity themselves. RLS without an identity
returns no private rows. Table owners/superusers bypass RLS; use those credentials
only for controlled migrations and service jobs. Runtime grants must be narrowly
provisioned with the eventual backend; this migration creates no login roles.

Share writes, auth identity changes, voice processing, training and privacy erasure
are trusted service operations with explicit authorization. Client SQL policies
expose neither those writes nor voice data. A recipient can read a shared stream
and its **complete event history**, including notes and previous corrections.
Explain this before sharing. Exercise names and measurement labels are snapshotted
in payloads, so sharing need not expose the owner's private catalogue.

Revocation stops future server access. Offline copies already downloaded cannot
be remotely guaranteed erased. V1 should fetch shared streams online and avoid
persisting them in the owner's local-first database; a future offline-sharing
feature needs a separate cache eviction/revocation design.

## Required repository validation before accepting an event

SQL checks identity ownership, uniqueness, basic payload shape, event immutability
and undo references. JSON Schema checks exact payload shapes. Neither alone checks
all domain rules. The future `WorkoutStore`/ingest boundary must:

1. Validate the versioned JSON Schema with UUID/date-time format checks and impose
   request size/operation-count limits. SQLite must use lowercase UUIDs and UTC
   RFC 3339 timestamps; Postgres uses native UUID/timestamptz.
2. Verify the user, unrevoked device and stream owner from authenticated context.
   Never accept an owner ID as authorization. Shared users cannot append events.
3. Match operations to stream kind, require valid creation, validate references,
   reject foreign catalogue IDs, and verify group/block/set/timer relationships.
4. Validate measurement IDs, accessible definitions, units, uniqueness, finite
   numbers, numeric ranges, whole counts and timestamps. Template targets must
   be planned; completed sets require a performed timestamp.
5. Validate correction lineage, known dependencies and Lamport advancement. Persist
   an accepted command and all derived projection updates atomically.
6. Treat an identical existing UUID as a successful retry; reject changed content.
   Never use `INSERT OR REPLACE` or upsert updates on events.
7. Resolve mutable reference-data conflicts under the chosen sync engine. Workouts
   retain snapshots, so catalogue rename conflicts cannot rewrite logged history.

## Applying and verifying

Apply each migration once on a new database; migration runners must track the
version. The files intentionally fail on repeat application. Enable SQLite foreign
keys on **every** connection. SQLite needs JSON functions and partial indexes;
Postgres targets version 17. No database has been deployed by this task.
The initial migrations were amended before their first acceptance. Recreate any
disposable databases made from the unaccepted draft; these files are not in-place
upgrades. After v1 acceptance, change schemas through reviewed incremental migrations
and version incompatible contract changes instead of editing this accepted baseline.

```sh
sqlite3 spotr.db < database/sqlite/001_initial.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f database/postgres/001_initial.sql
python3 -m venv .venv
.venv/bin/pip install -r tests/requirements.txt
.venv/bin/python -m unittest discover -s tests -v
# Optional PostgreSQL checks: use an expendable local DB with role/schema creation rights.
SPOTR_TEST_PGURL='postgresql:///spotr_schema_test' .venv/bin/python -m unittest discover -s tests -v
```

The Postgres tests create and remove a uniquely named schema and non-login role.
They never migrate existing application tables. The 100-event test checks database
capacity/integrity only; the 100-offline-sets end-to-end sync spike remains required.

Next: implement dataclasses/TypeScript types from the contracts, the pure replay
projector and its conflict tests, then `WorkoutStore` and the sync/auth spike.
