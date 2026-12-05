# App UI and onboarding

The native app and its Expo web/PWA preview share the same screens. The first run
introduces voice logging, shows a clearly labelled example, and explains microphone
and optional cloud voice use. Finishing onboarding and sound preferences persist on
the device. Onboarding can be revisited from Settings without deleting workouts.

## Design source

Adapted from Ali's `docs/design/README.md` and `apps/web` on `AMe_Hackathon`:
black backgrounds, `#B4F22E` lime, system type, rounded floating controls, quiet
hairline dividers. The bundled bubble render and wordmark come from that branch's
`apps/web/public/` assets. The voice orb animates with microphone volume and uses
a static fallback when Reduce Motion is enabled. Floating navigation and voice
surfaces use Ali's edge-refraction/blur material on Chromium and a frosted fallback
on other browsers. Native material support is described in the iOS integration docs;
the generic fallback has a subtle fill and specular rim, not a fake OS material.

The logging layout was informed by inspected Mobbin references:
[Hevy's set table](https://mobbin.com/screens/8bde1e5b-2e6a-4ff9-8079-40ac9b93d2b1) and
[ChatGPT's active Voice layout](https://mobbin.com/screens/37af439a-b431-4630-ae9a-3dc09762d6b1).
These inform structure and interaction, not Spotr's colours or branding. No third-party
screenshots are bundled in the app.

## Screens

- `/onboarding`: three steps; no microphone request or cloud opt-in on first launch.
- `/`: voice and typed commands, projected exercises/sets, uncertain-command
  confirmation, searchable exercise picker, direct weight/reps entry, and sound control.
  The current exercise and its table follow the projection's active block;
  earlier exercises remain visible below it.
- `/activity`: real recent event history, including corrections and undo.
- `/voice`: full-screen voice agent with a microphone-reactive lime orb, live
  transcript, current exercise/latest sets, command confirmation, explicit
  Listen/Stop, sound and typing controls. It shares the same event projection
  as Workout, including exercise switches, corrections and undo.
- `/settings`: sound, optional ElevenLabs connection, hands-free mode, configurable
  persisted wake phrase, and device-local data/privacy explanation.

Routing uses Expo Router. The workout/voice provider lives above navigation, so
moving between screens does not reset a workout or start another microphone.
Settings and Activity also expose Stop while recording. Existing parser, event
replay, SQLite and recognition paths remain the source of truth.

Opening Voice does not request microphone access until Listen is tapped. Closing
the session cancels an unsaved utterance and stops capture, including a permission
request that resolves after closing. On the web the orb uses a separate local-only
Web Audio analyser while recording; it does not store or upload visualization audio.
Native builds use recorder metering or levels from the existing realtime stream.

## Try on an iPhone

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

Workouts are stored locally. No sync, account or workout completion is invented
by the UI. Native iOS workout audio and Live Activity support have a separate
[integration and verification guide](locked-workout.md); the browser does not
provide locked-screen listening or a Live Activity. Optional cloud voice remains
off and its token stays in memory after each launch. A cold-launched shortcut
starts a workout and opens Settings when consent/configuration is absent; it
does not silently opt in or persist a tester credential.
