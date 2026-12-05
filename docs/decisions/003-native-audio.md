# ADR 003: Native audio capture for workout-long background listening

Issue: [#20 MVP-065](https://github.com/AvalancheTech/spotr/issues/20). Status: **proposed. iOS works in
the simulator. Physical-device evidence is pending, and #20 can't be accepted without it.**
Date: 24 November 2026. Inputs: [native requirements](../mobile/permissions-and-background.md),
[device matrix](../mobile/device-matrix.md), [privacy DPIA](../privacy/dpia.md).

## Decision

1. **Capture uses our own local Expo module** (`AudioProbe` in
   [`spikes/native-audio/modules/audio-probe`](../../spikes/native-audio/modules/audio-probe)), written in Swift and
   Kotlin. We don't use an off-the-shelf recording or voice wrapper. Capture, segmentation and
   recognition stay separate (recognition is #24). Generated `ios/` and `android/` directories stay
   reproducible: everything is configured in `app.json` and the module's own manifest and podspec.
2. **iOS:** `AVAudioSession` category `.playAndRecord`, mode `.default`, options
   `[.mixWithOthers, .allowBluetoothHFP, .defaultToSpeaker]`; `UIBackgroundModes = [audio]`; an `AVAudioEngine`
   input tap. The session is activated only while a workout is listening, and deactivated with
   `.notifyOthersOnDeactivation`. `mixWithOthers` keeps the user's music playing.
   `.default` mode (rather than `.voiceChat` or `.measurement`) is provisional. Choose it on a device by
   comparing recognition quality and music ducking (open question Q1).
3. **Android:** a foreground service with `foregroundServiceType="microphone"` that the visible
   Start action starts. It shows an ongoing notification with **Pause** and **End** actions, and records
   with `AudioRecord` from `VOICE_RECOGNITION` at 16 kHz mono. It returns **`START_NOT_STICKY`**: after the OS
   or the user kills it, capture is never restarted silently.
4. **Session generations:** every start increments a native generation number. Buffers, OS callbacks and
   delayed work carry the generation they were created under, and anything stale is dropped and
   counted. JS checks again: it accepts only events matching the active session ID and generation
   ([`session.ts`](../../spikes/native-audio/src/session.ts)). Resume always creates a new session.
5. **Privacy:** each buffer is reduced to an RMS level on the audio thread and then discarded. No audio,
   transcript or device *name* is persisted or sent to JS. Routes are recorded as port types only
   (e.g. `BluetoothHFP`), because names like "Sam's AirPods" are personal data.

## What requires native code

| Concern | Why JS can't do it |
| --- | --- |
| Audio session category, options and activation; background audio mode | AVFoundation APIs and Info.plist |
| Continuous capture while locked | JS timers and background tasks aren't live audio ([requirements](../mobile/permissions-and-background.md)) |
| Microphone foreground service, notification actions, `START_NOT_STICKY` | Android `Service` lifecycle |
| Interruptions (calls, Siri, other apps), route changes, media-services reset, engine reconfiguration | OS notifications and callbacks that must be handled on the audio side |
| Detecting another app silencing our mic (Android) | `AudioRecordingCallback.isClientSilenced` |
| Dropping stale buffers before they cross the bridge | Must happen where the buffers are produced |

JS keeps the workout and session UI, the second session check, and (in production) the shared domain
handlers and `WorkoutStore` writes. Native must not get its own SQL write path.

## Lifecycle contract (for #47, #51, #58)

| Event | iOS behaviour (spike) | Android behaviour (spike) | Product requirement |
| --- | --- | --- | --- |
| Start (visible) | Check permission → set category → activate → start engine | Check permission → `startForegroundService` → `startForeground(MICROPHONE)` → `AudioRecord` | Only from a user action. Never at app launch, sync or remote open |
| Background / lock | Continues (background audio mode) | Continues (foreground service) | Required |
| Interruption begins | `interrupted` state; buffers stop | `isClientSilenced` → `interrupted` | Show honest "paused by phone" state |
| Interruption ends | Restart engine if `.shouldResume`, otherwise `interruption_ended_needs_user` | `interruption_ended` | Resume only if the session is still valid |
| Route change | Logged; engine reconfiguration triggers a restart | Logged | Check the actual input route, not the output |
| Media services reset | Rebuild session and engine | n/a | Recover or show an error |
| No buffers for >2 s, not interrupted | `stalled` state (watchdog) | `stalled` state | Never a silent gap |
| Pause / End / sign-out | Remove tap, stop engine, deactivate session, increment generation | Stop and release recorder, stop service, increment generation | Late callbacks are dropped |
| Notification Pause/End | n/a | Service stops the engine | Same as in-app pause/end |
| Force-quit / reboot / OS kill | Process gone; no restart | `START_NOT_STICKY`; no restart | On next launch, state that listening stopped. Never claim capture |

## Minimum OS and build workflow

- **Product minimums:** iOS 26.0 and Android API 36 ([device matrix](../mobile/device-matrix.md)).
  The spike sets the iOS deployment target to 26.0 in `app.json` and the podspec. The Android module
  uses APIs up to 33 (`RECEIVER_NOT_EXPORTED`), so it is only supported on API 36+ devices. Raise the
  app's `minSdk` to 36 with `expo-build-properties` when this moves into `apps/mobile` (#40).
- **Build:** `pnpm install` → `cd spikes/native-audio` → `pnpm exec expo prebuild` → for iOS,
  `pnpm ios` (simulator) or `pnpm ios:device` (Release build on a cabled iPhone; needs your signing team
  in Xcode) → for Android, `pnpm android`. CNG regenerates `ios/` and `android/`; don't edit them.
- **Toolchain used here:** Xcode 27.2 (27B52), iOS 27.2 simulator, CocoaPods 1.17.0, Node 26.13.1,
  pnpm 11.11.0, Expo SDK 58 / RN 0.88.1.

## Pass/fail gate

A platform **passes** only when **each** supported OS major runs on a physical phone and shows all of the following:

1. **Two-hour locked run:** start in the foreground, lock within a minute, stay locked for ≥ 7,200 s.
   Pass needs capture coverage ≥ 99%, no gap > 2,000 ms outside a logged interruption, and no unlogged stall.
   (`evaluateRun` in `session.ts` encodes this.)
2. **Speech segments reach JS while locked:** at least 10 spoken test phrases during the locked period,
   each producing a delivered segment with `locked: true`.
3. **Interruption honesty:** an incoming call or Siri produces `interrupted` → `capture_restarted` (or
   `…needs_user`), and the evidence log shows the gap bounded by those events.
4. **Stop correctness:** pause, end and notification actions release the mic (the OS indicator turns
   off within 2 s), and the stale-callback test reports `staleDropped ≥ 1, synthetic delivered = 0`.
5. **Kill behaviour:** after force-quit or OS kill, capture does not resume and the mic indicator stays off.
6. **Battery/thermal:** record the battery percentage drop and the thermal state for the two-hour run. The
   ≤10 percentage points/hour target is judged under the pilot protocol (#76), not here. Record results
   either way.

**Fail** means any reproducible miss on a supported condition. Report it as a blocker on #20. Never
fall back to foreground-only listening without a product decision.

## Evidence so far

| # | Environment | Scenario | Result |
| --- | --- | --- | --- |
| E1 | iOS 27.2 simulator (iPhone 18 Pro), Debug | Build with Xcode 27.2 | **Pass**: `BUILD SUCCEEDED`, no warnings from AudioProbe |
| E2 | Same | Module loads, reports permission | **Pass** |
| E3 | Same | Start → 12 s capture, built-in mic route, level ≈ −55 dBFS | **Pass** (simulated host mic) |
| E4 | Same | Background 18 s → foreground | **Pass**: coverage rose 84% → 96%, 0 gaps, 1 speech segment delivered to JS while backgrounded |
| E5 | Same | Stale-callback test (inject 400 ms, pause) | **Pass**: native `staleDropped=1`, synthetic delivered = 0 |
| E6 | Same | Evidence JSON-lines log written (header, state, stats) | **Pass**, with no audio or device names |
| E7 | Same, before the host Mac granted Simulator mic access | Start | **Fail (environment):** `engine.start()` blocked, then CoreAudio aborted the process ("Initialize: RPC timeout. Apparently deadlocked"). See risk R1 |
| E8 | Android | Compile / emulator / device | **Not run.** No Android SDK on this machine. Kotlin is unverified |
| E9a | Physical iPhone 14 Pro (`iPhone15,2`), iOS 27.2, built-in mic, Release, free Personal Team | 10-minute mixed run: foreground → lock/background several times → one interruption → End | **Pass for its scope (gate 1 incomplete: 600 s, not 7,200 s).** Capture continued in the background and while locked: 95 of 123 five-second samples were in the background and 19 while locked, with coverage 99.8–100% before the interruption and **0 gaps**. 76 of 89 speech segments reached JS while backgrounded or locked. One interruption at 472 s (**Siri**, invoked while locked; route → `none`) ended with `capture_restarted` 6.3 s later (final coverage 98.9%). Thermal nominal. Battery stayed at 70% (iOS reports 5% steps, so this run is too short to measure). End released cleanly. The stale-callback test isn't in this session |
| E9 | Physical iPhone (iOS 26.x and 27.x), built-in mic, AirPods, WH-1000XM5 | Gate 1–6, two-hour locked runs | **Not run** |
| E10 | Physical Samsung (API 36/37) | Gate 1–6 | **Not run**; no device yet |

Simulator results show that the code paths work. They are **not** evidence of locked-screen capture,
Bluetooth routing, battery or thermals.

## Risks and open questions

- **R1 – a CoreAudio start can block and abort the process.** If `engine.start()` waits on a
  permission or HAL problem, CoreAudio may abort the app after about 60 s, and no Swift timeout can catch
  it. Production must call start only after `recordPermission == .granted`, never on the main thread, and
  show "starting…" UI. The device run should watch for slow starts.
- **R2 – `SFSpeechRecognizer` task limits.** If #24 picks it, the recognizer needs restarting during a
  workout without gaps in capture. This capture design keeps the engine independent of the recognizer, so
  restarts don't touch the mic.
- **R3 – Samsung power management** may stop foreground services in ways the emulator won't show.
  Needs E10.
- **R4 – the Android code has never compiled.** Compile it (`pnpm android`) before any review sign-off.
- **R5 – false speech segments** from the simple energy detector in gym noise. It's only a placeholder
  for #47 segmentation; don't judge accuracy from it.
- **F1 (from E9a): `protectedData*` notifications are a poor lock signal.** They flipped back to
  "unlocked" within about 1 s of locking several times, and sometimes fired twice. They track the
  data-protection key state, not the screen. Capture was unaffected. For the gate, use background
  state plus screen-off, and find a better lock signal (e.g. screen brightness or `isProtectedDataAvailable`
  polling with a grace period) before relying on the `locked` flag in metrics.
- **F2 (from E9a): interruption recovery has only been seen with the app returning to the foreground.**
  The Siri interruption's `capture_restarted` arrived 0.8 s after `app_foreground`. Phone calls are untested. Gate 3 still needs a run where the
  interruption ends while the phone stays locked.
- **F3 (from E9a): battery needs long runs.** iOS reports `batteryLevel` in 5% steps, so the battery
  impact can't be measured from short sessions.
- **Q1:** session mode (`.default` vs `.voiceChat` vs `.measurement`) and `allowBluetoothHFP`, which lowers
  music quality on AirPods. Decide from device runs with music playing.
- **Q2:** do we need Android `setCommunicationDevice` to choose a Bluetooth headset mic, or is the default
  route enough? Decide from the WH-1000XM5 run.

## Handoffs

- #24 builds recognition on this capture stream.
- #47 replaces the energy detector with real segmentation.
- #48 adds the recogniser adapters.
- #51 owns feedback, earcons and routes.
- #58 moves the module into `apps/mobile` with real workout lifecycle binding.
- #76 and #78 run the endurance and usability evidence.
- If this approach is accepted, the spike folder can be deleted once #58 lands.
