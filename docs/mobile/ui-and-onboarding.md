# App UI and onboarding

The native app and its Expo web/PWA preview share the same screens. The first run
introduces voice logging, shows a clearly labelled example, and explains microphone
and optional cloud voice use. Finishing onboarding and sound preferences persist on
the device. Onboarding can be revisited from Settings without deleting workouts.

## Design source

Adapted from Ali's `docs/design/README.md` and `apps/web` on `AMe_Hackathon`:
black backgrounds, `#B4F22E` lime, system type, rounded floating controls, quiet
hairline dividers. The bundled bubble render and wordmark come from that branch's
`apps/web/public/` assets. Static artwork avoids continuous animation and respects
reduced-motion preferences. Cards use a solid high-contrast fallback instead of
claiming to provide native Liquid Glass.

## Screens

- `/onboarding`: four steps on iOS (including beta activation), three on other platforms.
  No microphone request or cloud opt-in on first launch.
- `/`: voice and typed commands, projected exercises/sets, uncertain-command
  confirmation, visible listening/stop controls, and sound control.
- `/activity`: real recent event history, including corrections and undo.
- `/settings`: sound, optional ElevenLabs connection, hands-free mode, configurable
  persisted wake phrase, and device-local data/privacy explanation.

Routing uses Expo Router. The workout/voice provider lives above navigation, so
moving between screens does not reset a workout or start another microphone.
Settings and Activity also expose Stop while recording. Existing parser, event
replay, SQLite and recognition paths remain the source of truth.

## Try on an iPhone

Set `EXPO_PUBLIC_ACTIVATION_API_URL` to the landing site's HTTPS origin before bundling.
After installing the app, enter the activation key shown at signup. First activation
requires a connection; the app saves activation on the device for offline use. A key
cannot be reused after clearing app data or on another device.

Use the PR branch when building. With dependencies installed (`pnpm install
--frozen-lockfile`), `pnpm --filter @spotr/mobile start:go` opens an Expo Go tunnel;
scan its QR code in the iPhone camera with the matching SDK 58 Expo Go installed.
Typed logging works without credentials. Expo Go supports push-to-talk only when
its bundled recognition or configured fallback is available; native realtime
capture requires a development build.

For the native development build, use macOS and `pnpm ios --device` with the
connected phone and its existing signing configuration. For TestFlight, follow
the existing release workflow and obtain approval before any Apple account change.
This UI PR does not upload to Apple or modify an Apple account.

For a mobile-browser preview, build with `pnpm --filter @spotr/mobile build:pwa`
and serve with `pnpm --filter @spotr/mobile serve:pwa` behind an HTTPS preview.
Safari's Add to Home Screen installs the PWA. Browser support for microphone
recognition differs from a native build. The preview is not an iOS binary.

Workouts are stored locally. No sync, account, workout completion, background or
locked-screen listening is invented by the UI. Optional cloud voice remains off
and its token stays in memory after each launch.
