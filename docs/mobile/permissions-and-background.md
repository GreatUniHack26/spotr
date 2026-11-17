# Native microphone and background requirements

Requirements for [#19](https://github.com/AvalancheTech/spotr/issues/19), checked
against primary platform documentation on 17 November 2026. Companion:
[device inventory](device-matrix.md). This is an implementation handoff, not a claim
that microphone permissions/services are configured or tested in the scaffold.

## Shared behaviour

Starting a workout while the app is visible starts the listening flow after the
required grants and offline-model readiness check. Native capture must continue
while backgrounded or screen-locked for workouts up to two hours. Pause/end/logout
release capture and invalidate that session's late callbacks. App launch, sync,
reboot or opening someone else's workout must never activate the microphone.

Capture, speech segmentation and recognition are separate responsibilities. Keep
bounded audio in memory by default; retain only consented command clips/metadata.
Microphone access is separate from optional speech-improvement consent and from
online history-chat processing. No full-workout ambient archive. Keep manual logging
usable after permission denial; show clearly when hands-free logging is unavailable.

The native spike must prove safe command delivery through the shared domain/store
boundary while the React UI is suspended. JavaScript timers or a generic background
fetch task are not proof of live audio capture. Do not create a second SQL write or
validation path in Swift/Kotlin. Local writes, callbacks, interruption recovery and
recognition restarts must remain tied to the active workout/session generation.

## iOS

| Concern | Required configuration/behaviour | Source |
| --- | --- | --- |
| Microphone permission | Add a truthful `NSMicrophoneUsageDescription`; request recording access using `AVAudioApplication` at the relevant user action; handle denied/restricted states | [Record permission](https://developer.apple.com/documentation/avfaudio/avaudiosession/requestrecordpermission(_:)), [AVAudioApplication](https://developer.apple.com/documentation/avfaudio/avaudioapplication) |
| Audio session/background | Evaluate `AVAudioSession` with `playAndRecord` for capture plus feedback, and `UIBackgroundModes` containing `audio`; activate only for the workout and deactivate on stop | [playAndRecord](https://developer.apple.com/documentation/avfaudio/avaudiosession/category-swift.struct/playandrecord) |
| Music coexistence | Evaluate `mixWithOthers`; choose the audio session mode in #20 based on capture/feedback/music evidence rather than assuming voice-chat processing is suitable | [mixWithOthers](https://developer.apple.com/documentation/avfaudio/avaudiosession/categoryoptions-swift.struct/mixwithothers) |
| Headset input | Evaluate `allowBluetoothHFP`, inspect actual routes and handle changes; a connected Bluetooth output is not proof that the headset microphone is selected | [allowBluetoothHFP](https://developer.apple.com/documentation/avfaudio/avaudiosession/categoryoptions-swift.struct/allowbluetoothhfp) |
| Recognition permission, if using `SFSpeechRecognizer` | Add `NSSpeechRecognitionUsageDescription` and request Speech authorization; distinguish this from recording permission and contribution consent | [Speech authorization](https://developer.apple.com/documentation/speech/asking-permission-to-use-speech-recognition) |
| Offline `SFSpeechRecognizer`, if selected | Require `supportsOnDeviceRecognition` and `requiresOnDeviceRecognition`; do not silently fall back to server recognition | [On-device support](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition) |
| Other local recognition candidates | Assess `SpeechAnalyzer`/transcriber assets on iOS 26+ or a bundled recognizer; verify API-specific permissions, supported English locales/assets and device availability | [SpeechAnalyzer](https://developer.apple.com/documentation/speech/speechanalyzer) |

`SFSpeechRecognizer` is not a promise of a single two-hour task: Apple documents
limited task duration. Assess restart/segmentation without capture gaps if using it.
Keep API-specific permission requirements conditional: a locally bundled recognizer
or SpeechAnalyzer path is not automatically the same authorization flow as
SFSpeechRecognizer. The provider decision remains #20/#24, not this inventory.
[Recognizer lifecycle](https://developer.apple.com/documentation/speech/sfspeechrecognizer).

Handle interruptions, route disconnection, media-service resets and permission loss
as explicit state transitions. Resume only when the workout/session remains valid
and the OS permits it; otherwise show paused/error state and require user recovery.
Do not promise survival after force-quit/reboot or use silent playback as a keepalive.
Do not add Core Bluetooth scanning/permissions merely for ordinary OS-paired headset
audio; if a selected module actually uses Core Bluetooth, review its own permission
requirements. [Core Bluetooth requirements](https://developer.apple.com/documentation/corebluetooth).

## Android

| Concern | Required declaration/behaviour | Source |
| --- | --- | --- |
| Capture grant | Declare and request `android.permission.RECORD_AUDIO`; inspect grant/microphone availability before capture | [Microphone foreground service](https://developer.android.com/develop/background-work/services/fgs/service-types#microphone) |
| Background recording service | Declare `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, and a non-exported service with `android:foregroundServiceType="microphone"`; promote with the microphone service type and a notification | [Service declarations](https://developer.android.com/develop/background-work/services/fgs/service-types) |
| Start restrictions | Start from the visible workout-start interaction after the runtime grant; do not assume a background receiver, reboot or worker may start a microphone service | [While-in-use restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) |
| Notification controls | Provide an ongoing, truthful listening state with pause/stop actions; request `POST_NOTIFICATIONS` in context for normal notification visibility | [Notification permission](https://developer.android.com/develop/ui/compose/notifications/notification-permission) |
| Notification denial | The OS can still permit an FGS without notification permission, but its notice may appear only in Task Manager; test denial separately from microphone denial and make controls/state discoverable | [Notification denial behaviour](https://developer.android.com/develop/ui/compose/notifications/notification-permission#exemptions) |
| Offline recognition | Check on-device recognition availability/assets and use an explicitly local path if supported; otherwise assess a bundled engine. A network-capable default recognizer is not evidence of offline support | [SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer) |
| Bluetooth route control | Use supported audio routing APIs, inspect actual input/output and react to changes; assess `setCommunicationDevice` if the communication route is needed | [AudioManager](https://developer.android.com/reference/android/media/AudioManager), [Bluetooth audio routing](https://developer.android.com/develop/connectivity/bluetooth/ble-audio/audio-manager) |

The standard SpeechRecognizer API explicitly cautions against continuous recognition.
Do not treat repeated callbacks or `EXTRA_PREFER_OFFLINE` alone as proof of a two-hour
offline service. Capture/segment locally and prove the chosen recognition path in
#20/#24. Ensure English assets are ready during online setup, before claiming the
workout is offline-ready. [SpeechRecognizer reference](https://developer.android.com/reference/android/speech/SpeechRecognizer).

Request only Bluetooth permissions required by the actual APIs/module; do not add
scanning, location, health, calling or unrestricted battery permissions simply because
this is a fitness app. Start/stop/release the recorder and recognition resources in
the native lifecycle. Handle OS/user service termination without silently restarting
capture; an emulator passing does not establish Samsung power-management behaviour.
Short feedback must cooperate with music and audio focus rather than continuously
claiming playback focus. Headset input quality and music profile changes remain
physical follow-up tests.

## Permission and interruption scenarios

Run the [matrix checklist](device-matrix.md#scenario-checklist-and-evidence-handoff)
in #20 and the relevant integration issues:

1. Fresh install: explanation, grant/deny microphone, recognition grant if applicable,
   notification grant/deny on Android. Never record before authorization.
2. Start, lock/background, foreground, pause/resume, end and logout; verify meaningful
   audio and shared-store command delivery, then verify capture release and stale-result
   rejection. Inject equivalent lifecycle events in early automated/emulator tests.
3. Revoke permission or disable the microphone while active; incoming call/other audio
   interruption; headset disconnect/reconnect and route switch; OS service termination.
   Check honest state, manual fallback and safe recovery rather than silent gaps.
4. With network disabled after setup, recognize English and persist/reopen accepted
   commands. Test absent/offline assets and unavailable recognizers explicitly.
5. Later, perform real-phone two-hour battery/thermal/false-command checks under the
   [pilot protocol](../testing/pilot-protocol.md). Simulated timestamps or host battery
   readings are not phone endurance evidence.

No scenario is marked passed in this planning task. Physical Android testing is
scheduled for when a Samsung phone is acquired; it is not required to create this
inventory or begin implementation.

## Distribution requirements to recheck before beta

- Apple currently requires Xcode 26+/iOS 26+ SDK for App Store Connect uploads;
  the existing Xcode 27.2 build baseline exceeds that. Apple has announced an iOS 27+
  SDK requirement from April 2027. SDK requirements are separate from this product's
  iOS 26 minimum. Recheck at submission. [Current requirements](https://developer.apple.com/news/upcoming-requirements/),
  [announced April 2027 change](https://developer.apple.com/news/?id=k1mtkt1k).
- Use the correct signing/provisioning and TestFlight groups. The five-person internal
  team and approximately 100 external beta users are different audiences; external
  testing can require beta review. Prepare test information and a working account
  where needed. No signing credentials or submissions are created here.
  [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/).
- Explain the actual recording/background behaviour and visible indicators in review
  notes. Background modes must serve their intended purpose and recording must be
  disclosed. These are submission requirements, not a guarantee of approval.
  [App Review guidelines 2.5.4/2.5.14](https://developer.apple.com/app-store/review/guidelines/).
- Google Play currently requires new phone apps/updates to target Android 16/API 36+
  (effective 31 August 2026); the scaffold targets 36. Product minSdk 36 and compileSdk
  37 are separate concepts. Recheck before publishing. [Target API requirements](https://developer.android.com/google/play/requirements/target-sdk).
- Declare microphone FGS usage in Play Console with the user-triggered use case and
  demonstration video; complete privacy/data-safety disclosures for actual processing.
  Signed tester builds and account-specific distribution requirements remain #74.
  [Foreground service declarations](https://support.google.com/googleplay/android-developer/answer/13392821).

## Handoff

#20 owns capture/lifecycle feasibility and the native session-mode decision; #24 owns
recognition selection; #47/#48 integrate capture/recognizers; #51 owns feedback and
routes; #58/#59 bind workout lifecycle; #76/#78 provide physical endurance/usability
proof; #74 owns distribution. Privacy wording/consent remains #4. Use config plugins
or local Expo native modules so generated Swift/Kotlin projects remain reproducible.
Do not enable speculative permissions or select an audio library in this planning PR.
