# Spotr

Local-first strength and cardio logging in a React Native app for iOS and Android.
Starting a workout enables hands-free listening, including while the screen is
locked or the app is in the background. Listening can be paused and stops when
the workout ends. These are MVP requirements; the app is not implemented yet.

The initial database foundation is ready for domain models and `WorkoutStore`:

- [Data model, decisions and implementation rules](docs/data-model.md)
- [SQLite migration](database/sqlite/001_initial.sql)
- [Postgres migration](database/postgres/001_initial.sql)
- [Versioned event contract](database/contracts/event-v1.schema.json)
- [Voice contribution metadata contract](database/contracts/voice-metadata-v1.schema.json)
- [Example logged set](database/contracts/example-set-command.json)
- [Schema and contract verification tests](tests/test_schema.py)
- [MVP issue drafts, hierarchy and dependency order](docs/mvp-issues-draft.md)

See the data model for setup and schema tests. Auth, sync, STT providers, runtime
models and application code are not implemented yet.
