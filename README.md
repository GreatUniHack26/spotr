# Spotr

Local-first strength and cardio logging in a React Native app for iOS and Android.
Starting a workout enables hands-free listening, including while the screen is
locked or the app is in the background. Listening can be paused and stops when
the workout ends. These are MVP requirements; the current client tester uses foreground push-to-talk.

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

See the data model for setup and schema tests. Auth and sync are not part of the client voice tester.

## Try the client voice pipeline

Install the workspace dependencies with Node and pnpm as described in [local development](docs/development.md).

| Surface | How to run |
| --- | --- |
| Expo Go on iPhone | Run `pnpm --filter @spotr/mobile start:go` and scan the QR with an SDK 58 Expo Go client. Typed commands work without configuration; Expo Go needs the optional ElevenLabs service for microphone commands because it does not bundle native recognition. |
| Expo iOS development build | Run `pnpm ios`. The development build can use iOS on-device speech recognition when the locale is supported. |
| Safari PWA | Run `pnpm --filter @spotr/mobile build:pwa`, then `pnpm --filter @spotr/mobile serve:pwa` and open `http://localhost:4173`. For a phone, serve the same build on HTTPS; in Safari use **Share → Add to Home Screen**. Safari versions without on-device Web Speech need the optional service for microphone commands. |
| TestFlight | The [local Xcode workflow](#local-testflight-upload) does not require an Expo account. `apps/mobile/eas.json` points to the registered app and keeps the Apple account and team placeholders for a future EAS workflow. |

Try `start bench press` → `60 kg for 8` → `that was 7 reps` → `same again` → `undo`.
The parser runs on-device and also understands natural phrasing, such as “put me down for eight at sixty”,
“do the same again”, and “scratch that”.
Reload to verify that the workout and append-only event log reopen from local SQLite. Typed commands are deliberate edits
and bypass speech confidence checks. A confirmation chip is always available when confirmation is requested.

For optional ElevenLabs Scribe and generated speech, configure the tester proxy using `apps/mobile/.env.example`.
Keep the ElevenLabs API key on the server only; Expo public variables are embedded in the app.
For Expo, set the public URL of the HTTPS proxy (omit it for a same-origin PWA).
The proxy serves `GET /voice/status` on that origin and returns HTTP 503 with `{"status":"not-configured"}`
until the API key and tester token are configured. Restart the proxy after updating its environment.
The configured tester token allows 100 provider requests per UTC day across transcription, realtime token issuance, and speech
(`VOICE_TESTER_DAILY_LIMIT` overrides the cap). The counter is in memory and resets on restart.
Enable ElevenLabs in the tester and enter the separate tester access token. Do not distribute the
proxy or reuse the tester token for production. The PWA and native iOS development/TestFlight builds can
stream 16 kHz mono PCM directly to ElevenLabs using short-lived, single-use tokens from the proxy;
Expo Go still uses record-then-upload. Partials appear while listening. Server VAD and a local
silence detector end each utterance (`EXPO_PUBLIC_VOICE_SILENCE_MS` defaults to 900 ms).
Use **Hands-free wake phrase** and **Start listening** to require “hey spotr” before a command, or save
a custom phrase. Hands-free streams audio even before the wake phrase; it ignores commands without
activation, and sessions end after at most five minutes. Before enabling, review provider retention.
Realtime recognition biases toward the configured wake phrase, the active exercise, and catalogue aliases.
ElevenLabs charges 20% more for realtime transcription with keyterms.
ElevenLabs sends feedback audio incrementally; the PWA can play as it arrives if the browser supports
MP3 Media Source playback. Other clients play the completed clip, and system speech remains available.
Without the proxy, typed commands and supported on-device speech continue to work. Spotr does not save
recordings or raw transcripts in workout events.
The proxy requests ElevenLabs zero-retention mode by default (`ELEVENLABS_ZERO_RETENTION=true`).
For approved tests with non-enterprise keys that lack zero-retention access, set
`ELEVENLABS_ZERO_RETENTION=false` and restart the proxy. This enables provider logging:
ElevenLabs may retain recordings, transcripts, and feedback prompts under its terms.
Use synthetic audio when testing with logging enabled; keep zero retention on for pilot data
and complete the provider privacy/consent review before enabling cloud voice for a pilot.

**Integration:** `packages/domain/src/voice.ts` turns recognition results into typed intents and decisions.
Browser clients can import `parseCommand` and `defaultExerciseCatalogue` from `@spotr/domain`
and call `parseCommand({ text }, defaultExerciseCatalogue)`.
`apps/mobile/src/voice` handles capture, fallback, confidence normalization, and cloud feedback.
`WorkoutCommands` in `packages/domain/src/workout.ts` is where the teammate’s logging service
can replace the tester’s basic command compiler and projection; the UI calls `execute` and `project`.
`WorkoutStore` is the persistence boundary; its SQLite implementation in `apps/mobile/src/data/store.ts`
uses the accepted v1 migration on both surfaces (Expo SQLite on iOS, sql.js persisted to IndexedDB on web).
Regenerate the bundled migration and shared exercise catalogue with
`python3 scripts/catalogue/bundle_client.py <verified-Free-Exercise-DB-snapshot>`.
The tester does not implement sign-in, sync, or background listening.

### Local TestFlight upload

Use full Xcode and CocoaPods on macOS with the workspace's pinned Node and pnpm versions.
Run `bash apps/mobile/scripts/testflight.sh --dry-run` from the repo root to generate the iOS
project and archive an unsigned device release. The script regenerates `apps/mobile/ios`;
keep native configuration in Expo config plugins. Archives go to `~/spotr-testflight`
unless `TESTFLIGHT_OUTPUT_DIR` is set.

The registered App Store Connect app is **Spotter.AI** (Apple ID `6843320025`, SKU
`Spotter`, bundle ID `com.sportter.com`) on the FAWRY FOR BANKING & PAYMENT TECHNOLOGY team.
Before running `bash apps/mobile/scripts/testflight.sh --upload`, set:

- `BUNDLE_ID=com.sportter.com`.
- `APPLE_ID_EMAIL` and `APPLE_APP_SPECIFIC_PASSWORD` for an Apple Account with build
  upload access to Spotter.AI. `ASC_PROVIDER_PUBLIC_ID` defaults to FAWRY's App Store Connect
  provider public ID (`69a6de83-949f-47e3-e053-5b8c7c11a4d1`), not its Apple Developer team ID.
  To find another provider's public ID, run
  `bash apps/mobile/scripts/testflight.sh --list-providers` with those credentials.
- `APPLE_DIST_P12_BASE64` and `APPLE_DIST_P12_PASSWORD` for the password-protected
  Apple Distribution certificate and private key, plus `APPLE_PROVISIONING_PROFILE_BASE64`
  for the matching **App Store Connect distribution** profile (not Development, Ad Hoc,
  or Enterprise). `APPLE_TEAM_ID` defaults to `DNP3J4YTXL` and must match the profile.
  Supply these through secrets; never commit the files or their Base64 contents.
- To include the Live Activity, set `SPOTR_IOS_ENABLE_LIVE_ACTIVITY=1`. For manual
  signing, set `APPLE_LIVE_ACTIVITY_PROFILE_BASE64` to the separate App Store
  distribution profile for `com.sportter.com.LiveActivity`, issued for the same
  distribution certificate and team. Leave the flag unset for an app-only build.
- If the Mac is missing the signing certificate's intermediate, set `APPLE_WWDR_CERT_PATH`
  to the matching [Apple WWDR intermediate certificate](https://www.apple.com/certificateauthority/)
  file. The script imports it into the temporary signing keychain only.
- `LAST_TESTFLIGHT_BUILD_NUMBER` to the most recent uploaded integer build number (`0` for
  a first upload). The script uses that value plus one and preserves it during export.
- Optionally, `EXPO_PUBLIC_VOICE_PROXY_URL` to an approved HTTPS voice proxy. The provider
  API key stays on the server.

Use `--validate-only` to build and validate the signed IPA with Apple without uploading it.
For automatic signing instead, set `ASC_API_KEY_PATH` to an existing protected team API
key file (mode `400` or `600`, outside the repo), plus `ASC_KEY_ID`, `ASC_ISSUER_ID`,
and `APPLE_TEAM_ID`; omit the Apple Account and manual signing inputs.

Once Apple processes the upload, use App Store Connect to complete any export compliance
questions and assign the build to the intended TestFlight group.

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
