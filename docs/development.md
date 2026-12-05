# Local development

Foundation for [#3](https://github.com/AvalancheTech/spotr/issues/3).
Use the existing checkout and branch from `develop` for each feature.

## Runtime baseline

| Tool | Baseline |
| --- | --- |
| Node.js | 26.3.0 (`.node-version`); supported range 26.x |
| pnpm | 11.11.0 (`packageManager` in root `package.json`) |
| Python | 3.13.15 (`services/api/.python-version`); supported range 3.13.x |
| uv | 0.9.11 used for verification; manages the separate API virtual environment |
| Expo / React Native / React | SDK 58 / 0.88.1 / 19.3.0; exact resolved versions in `pnpm-lock.yaml` |
| iOS | macOS with Xcode 27.2, its iOS simulator SDK/runtime and CocoaPods 1.17.0 |
| Android | JDK 25, SDK Platform 37.0, Build Tools 37.0.0, NDK 27.1.12297006; generated Gradle wrapper 9.4.1 |

Native compiler/SDK versions are the provisional build baseline, not a promise that
all older/newer tools work. Product OS/device support is defined separately in the
[acceptance contract](product/mvp-acceptance.md) and pinned in #19. SDK deployment
minimums do not replace that product support policy.

## First install

Install Node/pnpm and uv, then run from the repository root:

```sh
pnpm install --frozen-lockfile
uv sync --project services/api --locked
cp services/api/.env.example services/api/.env
```

The environment example documents where future service settings belong; the scaffold
needs no environment values. Set server host/port through shell `UVICORN_HOST` /
`UVICORN_PORT` or CLI options, not the env file. Do not commit real
credentials. No hosted backend, Expo account, signing identity or production database
is needed for the scaffold checks or unsigned simulator/debug builds. uv installs
Python if necessary and keeps dependencies in `services/api/.venv`; do not install
service dependencies into the system Python. Commit both lockfiles when dependencies
change. pnpm uses its default isolated layout, supported by Expo SDK 58.

## Layout and boundaries

- `apps/mobile`: one React Native app for iOS and Android. `index.ts` loads Expo
  Router, `src/app/` defines screens, and `src/App.tsx` provides shared workout and
  voice state; it imports `@spotr/domain` through `workspace:*`.
- `packages/domain`: internal, platform-independent TypeScript source exports.
  It currently exports only the existing event schema version. Future models, parser,
  handlers, replay and store interfaces belong here after their prerequisite issues;
  do not create separate mobile/native implementations of domain rules.
- `services/api`: isolated Python package `spotr-api`, with `spotr.main:app` and an
  unauthenticated `/health` scaffold endpoint. Domain/auth/service routes come later
  under #37 and related issues; this endpoint exposes no user data.
- `database` and root `tests`: the existing migrations, contracts and schema suite,
  preserved without changes. API development dependencies include JSON Schema checks.

`packages/domain` exports TypeScript source directly for Metro and the Node 26 test
runner. Its build emits JavaScript/declarations into ignored `dist/`; it is an internal
workspace package, not a publishable npm package. Mobile and API versions/configuration
are independent; do not import the TypeScript package into Python.

## Commands from the root

| Command | Purpose |
| --- | --- |
| `pnpm dev:mobile` | Metro in development-client mode; connect an already installed native development build |
| `pnpm dev:api` | Reloading local API, using `services/api/.env`; verify `http://127.0.0.1:8000/health` |
| `pnpm lint` | ESLint for TypeScript/JavaScript and Ruff for the API |
| `pnpm typecheck` | TypeScript checks for both workspaces and strict mypy for API source |
| `pnpm test` | Workspace smoke/contract tests, API HTTP health test, existing schema suite |
| `pnpm test:schema` | Existing SQLite/JSON Schema suite; Postgres runs only when explicitly configured |
| `pnpm build` | Domain declarations/JS, both Metro/Hermes bundles, Python wheel/source distribution |
| `pnpm native:generate --no-install` | Generate provisional `ios`/`android` projects without installing CocoaPods |
| `pnpm ios` | Generate as needed, compile and install an iOS development build, start Metro |
| `pnpm android` | Generate as needed, compile and install an Android development build, start Metro |

`pnpm build` is a packaging check, not native compilation. ESLint remains on 9.x because
Expo's current React/import plugins do not support ESLint 10. CI automation is #17;
these commands provide its integration boundary without adding a workflow here.

For Postgres schema checks, use an **expendable local database** with the privileges
required by [the schema setup](data-model.md). The test suite creates/removes a
unique schema and non-login role; it requires schema/role creation rights. Never
point this variable at a shared or production database.

```sh
SPOTR_TEST_PGURL=postgresql://localhost/spotr_schema_test pnpm test:schema
```

A missing Postgres URL produces explicit skips locally. #17 must require Postgres
and all optional contract checks in isolated CI; a local skip is not evidence of a pass.

### Workout sync

Apply `database/postgres/001_initial.sql` to a disposable PostgreSQL 17 database.
Set `DATABASE_URL` to a **non-owner**, non-`BYPASSRLS` login with schema usage,
`SELECT, INSERT` on `users, devices, streams, events, exercises`, and `SELECT` on
`stream_shares` (needed by the stream/event RLS policies). The API will not sync
as the migration owner. `/health` does not require the database.

For an isolated development server, set `SPOTR_SYNC_ALLOW_DEV_AUTH=true`. The API
then accepts the local owner UUID in `X-Spotr-User-Id`, optionally protected by
`SPOTR_SYNC_API_TOKEN`. Point the mobile app at it with `EXPO_PUBLIC_SYNC_API_URL`
and, if needed, `EXPO_PUBLIC_SYNC_API_TOKEN`. Only use disposable dev tokens in
public Expo variables; they are bundled with the app. Web development can allow
the PWA origin via `SPOTR_SYNC_CORS_ORIGINS`.

Never enable header-based dev auth on a shared server. The authenticated API
accepts an HS256 bearer token signed with the server-only `SPOTR_SYNC_JWT_SECRET`,
with an account UUID as `sub` and a valid `exp`. Account sign-in, secure token
delivery, and binding a second installation to the same account are not part of
this integration.

Set `SPOTR_TEST_SYNC_PGURL` to the disposable runtime database for the real-Postgres
API tests. To include the SQLite-to-HTTP test in the mobile suite, start the local
API against that database and set `SPOTR_TEST_SYNC_API_URL` (and
`SPOTR_TEST_SYNC_TOKEN` if dev auth uses a token).

## Native development builds

This is a provisional Expo development-build/prebuild setup, following
[Expo's monorepo guidance](https://docs.expo.dev/guides/monorepos/) and
[local compilation workflow](https://docs.expo.dev/guides/local-app-development/).
`expo-dev-client` is installed; start commands explicitly use `--dev-client`.
Expo Go cannot validate the future native listening behaviour and is not the test path.

### iOS

Install Xcode, open it once to complete its platform/component installation, accept
its license, and install an iOS simulator runtime in Xcode Settings. Ensure
`xcode-select -p` points at the intended full Xcode installation. Install CocoaPods
(for example `brew install cocoapods`), select a simulator and run `pnpm ios`.
Local simulator builds do not need Apple signing credentials. Physical-device builds
require your team's own signing setup; release signing/distribution belongs to #74.

#### Iterate on a physical iPhone before TestFlight

Install the SDK-matched development client on the connected, trusted iPhone once.
Enable Developer Mode on the device and select the team's Apple Development signing
in the generated Xcode project. If Live Activity is enabled, provision the
`com.sportter.com.LiveActivity` extension with the same team as the main app.
From `apps/mobile`:

```sh
pnpm exec expo run:ios --device --no-bundler
pnpm exec expo start --dev-client --tunnel --port 8092
```

Open the Metro QR/link on the phone in the installed Spotr development client.
Use Fast Refresh for JavaScript and assets; rerun the install command for native
module, entitlement, Info.plist or config-plugin changes. Don't build or upload
another TestFlight binary for these iterations. For a remote device, the EAS
`development` profile is an alternative after registering its UDID and provisioning
both targets: `eas build --platform ios --profile development`. EAS requires a
linked project and team credentials. When both builds use `com.sportter.com`, the
local development install and the TestFlight install replace one another.

After phone QA, use the unchanged `testflight` profile or the release script.
Expo dev-client tooling is for debug builds; the store Release bundle launches
normally and does not load Metro links. A new native Release still requires
App Store Connect processing.

For compile-only verification without launching a simulator:

```sh
pnpm native:generate --no-install
(cd apps/mobile/ios && pod install)
xcodebuild -workspace apps/mobile/ios/Spotr.xcworkspace -scheme Spotr \
  -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath apps/mobile/ios/build/DerivedData CODE_SIGNING_ALLOWED=NO build
```

### Android

Install Android Studio and its SDK Manager, or the Android command-line tools.
Install Platform Tools, SDK Platform 37.0, Build Tools 37.0.0 and NDK 27.1.12297006,
accepting the SDK licenses. Configure `ANDROID_HOME` for your SDK directory and
`JAVA_HOME` for JDK 25; add `$ANDROID_HOME/platform-tools` to your shell's PATH.
On macOS the usual SDK path is `$HOME/Library/Android/sdk`; Windows/Linux use their
own local paths. Do not commit machine-specific paths or `local.properties`.

Use Android Studio Device Manager to create an emulator with a supported image,
or connect a device with USB debugging enabled. Verify `adb devices`, then run
`pnpm android`. To compile an APK without an emulator:

```sh
pnpm native:generate --no-install
(cd apps/mobile/android && ./gradlew :app:assembleDebug --no-daemon)
```

The APK is generated at `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
It uses a development/debug signing key, never a production release key.

### Native customization and later audio work

Native directories are generated and ignored. Configure identifiers/settings in
`app.json`; add durable native changes through Expo config plugins or local Expo
modules, not hand edits that regeneration would discard. Swift/Kotlin modules and
Android microphone foreground services can be added at the owning audio issues.
Rebuild the development client after native changes. Do not run `native:generate`
while another native build is running; regeneration may replace those directories.

No microphone permissions, background modes, recording library or service declarations
are enabled by this scaffold. #20 proves the native audio approach before selecting
those details. Its outcomes may refine this provisional build choice. Later work must
keep workout-triggered background/locked-screen listening, stop/pause/logout cleanup
and offline operation from #2; compilation alone does not prove these behaviours.

## Verification evidence

Verified on 17 November 2026 with the runtime baseline above:

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`, `uv sync --project services/api --locked` | Passed |
| `pnpm lint`, `pnpm typecheck` | Passed; ESLint's React detection emits a nonfatal warning for the framework-independent domain package |
| `pnpm test` | Two workspace tests and one API HTTP test passed; 24 existing SQLite/contract checks passed, 31 Postgres checks explicitly skipped (no disposable DB configured) |
| `pnpm build` | Domain JS/declarations, iOS/Android Hermes bundles, API wheel/source distribution built |
| `expo install --check`, Expo Doctor from `apps/mobile` | Dependencies compatible; 20/20 doctor checks passed |
| `pnpm dev:api`, HTTP `GET /health` | Local server started with the example environment; returned 200 and `{"status":"ok"}`; server stopped after verification |
| iOS native Debug compile | Passed through XcodeBuildMCP `build_sim`, scheme Spotr, iPhone 18 Pro / iOS 27.0 destination, Xcode 27.2 SDK, `CODE_SIGNING_ALLOWED=NO`; `Spotr.app` produced |
| Android native Debug compile | `:app:assembleDebug --no-daemon` passed and produced the debug APK; first attempt failed on repository DNS/downloads, retry passed with transient JVM DNS caching disabled |

iOS emitted upstream Expo/React Native header/deprecation warnings; Android emitted
upstream deprecation warnings for future Gradle versions. Neither build had a remaining
compile error. Do not change the Gradle wrapper independently of the Expo/RN baseline.
No simulator/emulator app launch, physical-device, listening, auth, sync or product-flow
behaviour is claimed by this foundation. Those checks belong to their implementation
and release issues. See the implementation PR and issue #3 for delivery links.
