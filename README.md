# Spotr

Local-first strength and cardio logging in a React Native app for iOS and Android.
Starting a workout enables hands-free listening, including while the screen is
locked or the app is in the background. Listening can be paused and stops when
the workout ends. These are MVP requirements; the current app is a development scaffold, without workout or listening features.

The initial database foundation is ready for domain models and `WorkoutStore`:

- [Data model, decisions and implementation rules](docs/data-model.md)
- [SQLite migration](database/sqlite/001_initial.sql)
- [Postgres migration](database/postgres/001_initial.sql)
- [Versioned event contract](database/contracts/event-v1.schema.json)
- [Voice contribution metadata contract](database/contracts/voice-metadata-v1.schema.json)
- [Example logged set](database/contracts/example-set-command.json)
- [Schema and contract verification tests](tests/test_schema.py)
- [Accepted schema v1 review and fingerprints](docs/testing/schema-v1-acceptance.md)
- [MVP issue drafts, hierarchy and dependency order](docs/mvp-issues-draft.md)
- [Published phase plan and five-person allocation](docs/mvp-delivery-plan.md)
- [MVP acceptance contract](docs/product/mvp-acceptance.md)
- [Test and pilot protocol](docs/testing/pilot-protocol.md)
- [Device inventory and coverage plan](docs/mobile/device-matrix.md)
- [Native permissions and background audio requirements](docs/mobile/permissions-and-background.md)
- [Exercise catalogue source, licence and importer](docs/data/catalogue-license.md)
- Privacy requirements: [data inventory](docs/privacy/data-inventory.md),
  [DPIA](docs/privacy/dpia.md), [notices v1](docs/privacy/consent-notices/v1.md),
  [retention and erasure](docs/privacy/retention-and-erasure.md)

See the data model for setup and schema tests. Auth, sync, STT providers and runtime domain
models are not implemented yet; mobile and API scaffolds provide the build foundation.

## Development

See [local setup and commands](docs/development.md) for the pnpm workspace, Expo native
development builds, shared TypeScript package and isolated FastAPI service.

## MVP delivery plan

Start with the [MVP roadmap and five-person work split](https://github.com/AvalancheTech/spotr/issues/5).
Issues specify proposed files, integration boundaries, acceptance criteria and verification.
Parent issues group workstreams; phase milestones define delivery gates, and native
GitHub blocker links define the task order inside each phase.

| Phase | Exit outcome |
| --- | --- |
| [01 — Foundations](https://github.com/AvalancheTech/spotr/milestone/1) | Build/CI, accepted schema, success criteria, privacy requirements and device matrix |
| [02 — Feasibility and contracts](https://github.com/AvalancheTech/spotr/milestone/2) | Native audio/data/STT evidence, catalogue, grammar and shared types |
| [03 — Domain engine and platform base](https://github.com/AvalancheTech/spotr/milestone/3) | Validation/replay/handlers, storage interfaces, auth and app shell |
| [04 — Offline sync and speech integration](https://github.com/AvalancheTech/spotr/milestone/4) | Real convergence and integrated recognition/parser/confirmation pipeline |
| [05 — Complete workout experience](https://github.com/AvalancheTech/spotr/milestone/5) | Workout/routine/customization/sharing/coach/contribution flows and native listening lifecycle |
| [06 — Release validation](https://github.com/AvalancheTech/spotr/milestone/6) | Signed builds, deployment, privacy/security, device/soak and recovery evidence |
| [07 — Gym pilot and MVP acceptance](https://github.com/AvalancheTech/spotr/milestone/7) | Measured pilot results, verified blocker fixes and go/no-go decision |

Suggested lanes A–E are ownership slots, not assigned people. Their initial totals
are 47, 48, 46, 47 and 48 relative effort units; these are estimates, not days.
Pick lane owners and reviewers, then rebalance after spikes. Tasks in the same lane
still follow blockers; pair on reviews, testing and fixes when dependencies limit
parallel work. Scope and estimates are maintained in the roadmap rather than
assuming equal issue counts imply equal effort.

The schema v1 baseline is reviewed and accepted under issue #18; no mobile/backend feature
is complete merely because its issue exists. Physical-device proof of background
and locked-screen listening on both platforms is a required MVP gate.
