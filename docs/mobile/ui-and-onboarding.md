# App UI and onboarding

## Routine suggestions

The default preset uses three working sets of 8–12 repetitions, a starting point
consistent with the [ACSM progression position stand](https://pubmed.ncbi.nlm.nih.gov/19204579/).
Two sets to failure is an opt-in lower-volume preset, not a claim that failure
is superior: [Grgic et al.](https://pubmed.ncbi.nlm.nih.gov/33497853/) found that
failure training is not required for gains in strength or muscle size. The
failure presets use mostly machine and cable exercises and ask users to stop
when they cannot complete another clean rep. The two-minute rest is an adjustable
starting point, not an optimum; [Schoenfeld et al.](https://pubmed.ncbi.nlm.nih.gov/26605807/)
found benefits with longer rests in resistance-trained men.

## App overview

The native app and its Expo web/PWA preview share the same screens. The first run
introduces voice logging, shows an interactive labelled example, sets weight units,
and asks for microphone/speech permissions only after the matching explanation.
Finishing onboarding, units and sound preferences persist on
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

- `/onboarding`: seven steps on iOS, including beta activation after the introduction.
  Other platforms have six steps: introduction, interactive exercise-switch preview,
  units, microphone, speech recognition, and readiness/sound. Allow buttons invoke
  real OS/browser permission APIs. Granted/blocked/unavailable states are distinct;
  blocked users can open native Settings, check again, or continue manually.
  Browser permission probes stop acquired microphone tracks before returning.
  No cloud voice is enabled by onboarding.
- `/`: manual logging only: projected exercises/sets, searchable exercise picker,
  and inline weight/reps/check rows. Draft rows are marked New and excluded from
  the saved-set count. All visits to an exercise share one section, with each set
  shown once. Previous columns still use the immediately preceding visit, never a
  future visit. All displayed weights use the selected kg/lb unit, including
  Previous, Voice and the Live Activity; original values/units stay in events.
  The current exercise and its table follow the projection's active block;
  earlier exercises remain visible below it.
- `/activity`: real recent event history, including corrections and undo.
- `/voice`: full-screen voice agent with a microphone-reactive lime orb, live
  transcript, compact current exercise, confirmation, and fixed bottom message,
  microphone and end controls. Both text and speech use the same processing.
  Expanded set details have their own Close control. Typing collapses details and
  allows the orb region to shrink for the keyboard. It shares the same event projection
  as Workout, including exercise switches, corrections and undo.
- `/settings`: sound, optional ElevenLabs connection, hands-free mode, configurable
  persisted wake phrase, and device-local data/privacy explanation.

Routing uses Expo Router. The workout/voice provider lives above navigation, so
moving between screens does not reset a workout or start another microphone.
Settings and Activity also expose Stop while recording. Existing parser, event
replay, SQLite and recognition paths remain the source of truth.

Opening Voice does not start capture until the microphone control is tapped. Closing
the session cancels an unsaved utterance and stops capture, including a permission
request that resolves after closing. On the web the orb uses a separate local-only
Web Audio analyser while recording; it does not store or upload visualization audio.
Native builds use recorder metering or levels from the existing realtime stream.

## Onboarding research and adaptation

The complete 18-screen Hevy onboarding and 12-screen Pushr onboarding were inspected
through Mobbin, alongside fitness setup examples from Tonal, Centr and Fitbit.
Hevy separates unit selection, optional capability access and in-product previews;
Pushr explains its camera-dependent interaction before a dedicated permission CTA,
then explains Health separately. These are structural references, not copied screens.
Spotr uses one setup decision per screen, a persistent bottom primary action, an
interactive voice-to-set preview, and explicit permission results. It does not copy
account gates, research consent, review quotes, paywalls or pressure after skipping.
Only permission/feature explanations and functional labels remain; motivational
taglines and decorative helper text were removed at Mohamed's request.

## Try on an iPhone

Set `EXPO_PUBLIC_ACTIVATION_API_URL` to the landing site's HTTPS origin before bundling.
After installing the app, enter the activation key shown at signup. First activation
requires a connection; the app saves activation on the device for offline use. If the
connection drops during activation, retry with the same key. The app uses an ID saved
before the first request. A key cannot be reused after clearing app data or on another device.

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
off and its token stays in memory after each launch. The foreground shortcut
opens Voice and uses on-device hands-free speech when cloud access is absent.
Widget-enabled iOS 18 builds also include an AudioRecordingIntent with a
navigation-independent React root. It requires previously granted permissions
and an enabled Live Activity; physical-device cold-start/locked behavior remains
unverified. Neither path silently opts into cloud audio or persists a credential.
