# Siri AI intent routing for Spotr

Status: research notes for the `siri-intent-routing` branch. Nothing here is implemented yet.

## Why

Today Spotr keeps its own microphone open for the whole workout:

- `src/voice/mic.ts` sets `playAndRecord` + `voiceChat` + `allowBluetoothHFP`.
- `src/voice/local-continuous.ios.ts` sets `playAndRecord` + `allowBluetooth`.

While an app holds a Bluetooth HFP input, AirPods switch from A2DP (stereo music) to the HFP call profile. That gives low-bandwidth mono audio for both the mic and the music, which is the quality drop users hear.

With Siri AI, Siri does the listening and speech understanding. Spotr only receives a structured call ("log 100 kg × 5 on bench"), so Spotr never needs to hold the mic during a workout.

Not verified yet: how Siri's own capture affects music during the few seconds of a request (ducking or a brief profile switch). Measure this on a device before relying on it.

## What Apple released

The **Siri AI Developer Preview** was announced on 3 Nov 2026 with the 27.3 betas.

| Item | Detail |
|---|---|
| OS / tools | iOS 27.3+, Xcode 27.3 |
| Device | Supports Apple Intelligence (iPhone 15 Pro or newer) |
| Region | Siri AI is not available in the EU (UK is fine) |
| Who gets it | Development-signed builds and **internal** TestFlight only |
| Who doesn't (yet) | External TestFlight and App Store users. App Store submissions open in spring 2027 |
| Shipping the code | The API is additive and is ignored on unsupported builds, so it can ship now |

### Routing rules (the key part for Spotr)

A request that does **not** name the app is routed to:

1. the app in the foreground,
2. the app that owns an **active Live Activity**, or
3. the app mentioned earlier in the same Siri conversation.

If the app is only in the background, the request must name it ("…in Spotr").

**For Spotr:** we already start a workout Live Activity (`targets/live-activity`, `SpotrWorkoutModule.syncLiveActivity`). While it is active, a lifter can say *"Hey Siri, 100 kilos for 5"* with the phone locked in their pocket and it routes to Spotr, without saying "Spotr".

### Building blocks

1. **Tool intents:** `@AppIntent(.tool)` on an `AppIntent` adds conformance to `ToolIntent`, making it a tool Siri can call.
   - Give a `title` and a `description` for the intent and for every `@Parameter`. Include units, ranges and formats; Siri reads these like a function-calling schema.
   - Good tools are one-sentence actions whose parameters come straight from the request.
   - Don't make tools of widget-config intents, intents that are only a step inside a shortcut, or intents with side effects that need an explicit start (pay, delete) unless they confirm first.
2. **Entities:** `AppEntity` types indexed in Spotlight (`IndexedEntity`). Siri finds content through the Spotlight semantic index, falling back to `EnumerableEntityQuery` for short lists.
   - `@AppEntity(.generable)` (`GenerableEntity`) lets Siri build a transient entity straight from the request.
   - `IntentAuthenticationPolicy` and `visibility: .internal` control what Siri may show.
3. **App skills:** add one `Skills.skillsbundle` to the app target, with `Skills/<name>/SKILL.md` per skill.
   - Frontmatter has only `name` (matching the folder) and a one-line `description` of up to 1024 characters.
   - The body is free text of up to 10,000 characters. It is guidance, not deterministic control.
4. **Responses:** return `.result(dialog:)` for spoken replies and a `CardSnippet` for visual cards.
5. **Testing:** the Siri Integration Advisor in Xcode, the Siri Evaluations framework, and App Intents Testing. Skills must be tested on a real device, not the Simulator.

Gotcha: **adding any tool intent makes the app's App Shortcuts unavailable to Siri.** They still work in Spotlight and the Action button. Our `SpotrShortcuts` "Start a workout with Spotr" phrase must therefore also exist as a tool intent.

Related, already shipping (iOS 26/27):

- `supportedModes: IntentModes` (`.background` / `.foreground`) controls where an intent runs.
- `LongRunningIntent` extends background run time beyond about 30 s.
- `LiveActivityIntent` runs intents from a Live Activity.
- `AVAudioSession.CategoryOptions.bluetoothHighQualityRecording` (iOS 26) gives full-bandwidth AirPods recording with HFP as a fallback.
  - It is not in the EU and works only in `default` mode, not `voiceChat`.
  - It is a cheap win for the fallback mic path, even before Siri.

## Proposed Spotr design

### Tools (Swift, `apps/mobile/native/` or a new `modules/spotr-siri`)

| Tool | Parameters (title: description) | Notes |
|---|---|---|
| `LogSetIntent` | exercise: `ExerciseEntity` (optional; defaults to the current exercise); weight: Double ("Weight lifted, in the unit spoken"); unit: `WeightUnitEnum` (kg/lb); reps: Int ("1–100 repetitions"); rpe: Double? | Main tool. Returns dialog "Logged bench 100 kg × 5" |
| `CorrectLastSetIntent` | weight?, reps? | "Actually that was 4" |
| `UndoLastSetIntent` | — | Creates a correction event (never deletes) |
| `SwitchExerciseIntent` | exercise: `ExerciseEntity` | "Switch to squat" |
| `StartRestIntent` | seconds: Int ("Rest length in seconds, 15–600") | Updates Live Activity `restEnd` |
| `StartWorkoutIntent` | routine: `RoutineEntity`? | Replaces the App Shortcut for Siri; starts the Live Activity |
| `FinishWorkoutIntent` | — | Use `requestConfirmation` before finishing |
| `WorkoutStatusIntent` | — | "What's my next set?" Read-only |

All tools run in the background: `supportedModes = .background`, with no `openAppWhenRun`.

### Entities

- `ExerciseEntity`: indexed from the exercise catalogue, with synonyms ("bench", "flat bench") in the description so Siri resolves slang.
- `RoutineEntity`: indexed from saved routines.
- `WorkoutSetEntity`: transient. It could be `.generable` so Siri fills weight/reps/unit directly.
- Use `.requiresAuthentication` on anything that exposes history; nothing sensitive is spoken on the lock screen.

### App skill

`Skills/log-workout/SKILL.md` covers how to resolve "same again", default to the current exercise, ask instead of guessing on odd numbers (our "check me" rule), and never finish a workout without confirmation.

### Getting the call into our data

Intents run in Swift, but the store lives in JS/SQLite (`src/data`, `@spotr/domain` `WorkoutCommands`). Options:

1. **Queue and drain (recommended to start).** The intent writes a command to a small native queue (App Group `UserDefaults` or file) and posts a notification. JS drains the queue through `SpotrWorkoutModule` using the same path as `SpotrWorkoutRequest`. The intent returns once JS confirms, with a timeout, which keeps all parsing and validation in `@spotr/domain`.
2. **Headless JS:** reuse `SpotrBackgroundStart`'s headless root view to run `commitCommand` when the app was suspended.
3. **Native SQLite write:** append an event row directly from Swift. This is the fastest, but it duplicates domain rules, so avoid it unless 1 and 2 are too slow.

Every tool call becomes the same event-v1 command our voice path produces (`source: 'siri'`). That keeps sync, undo and "check me" unchanged.

### Fallbacks

Keep the current wake-word / continuous mic path for devices that don't qualify:

- Android
- iPhones without Apple Intelligence
- the EU
- external TestFlight and App Store users until spring

Add a setting: **Voice engine: Siri (recommended) / Spotr mic**. On the Spotr mic path, add `bluetoothHighQualityRecording` where the route supports it.

## Step-by-step plan

1. Install the Xcode 27.3 beta and set an iOS 27.3 beta device to a supported region. Use a development build (`eas build --profile development` or `npx expo run:ios`).
2. Convert `StartWorkoutIntent` to `@AppIntent(.tool)`, keeping `SpotrShortcuts` for Spotlight and the Action button.
3. Add `LogSetIntent` with the queue-and-drain bridge. Test "Hey Siri, 100 kilos for 5" with the app in the foreground, then locked with the Live Activity showing.
4. Add `ExerciseEntity` + Spotlight indexing, then the remaining tools.
5. Add `SKILL.md`, then run the Siri Integration Advisor and Siri Evaluations.
6. Measure music quality and latency with AirPods: current mic path vs `bluetoothHighQualityRecording` vs Siri.
7. Wire the engine setting and the fallbacks.

Native files are generated by config plugins (`native/withWorkoutNative.js`); don't edit `ios/` by hand. New Swift files and the `Skills.skillsbundle` need to be added to the app target from the plugin.

## Reading list

- Siri AI Developer Preview: https://developer.apple.com/documentation/appintents/siri-ai-developer-preview
- Bringing custom actions and content to Siri: https://developer.apple.com/documentation/appintents/bringing-custom-actions-and-content-to-siri
- ToolIntent: https://developer.apple.com/documentation/appintents/toolintent
- Orchestrating complex actions with app skills: https://developer.apple.com/documentation/appintents/orchestrating-complex-actions-with-app-skills
- Apple Intelligence and Siri AI: https://developer.apple.com/documentation/appintents/apple-intelligence-and-siri-ai
- App Intents updates (Dec 2026): https://developer.apple.com/documentation/updates/appintents
- WWDC26 "Build intelligent Siri experiences with App Schemas": https://developer.apple.com/videos/play/wwdc2026/240/
- WWDC26 "Explore advanced App Intents features for Siri and Apple Intelligence": https://developer.apple.com/videos/play/wwdc2026/343/
- IntentModes: https://developer.apple.com/documentation/appintents/intentmodes
- LongRunningIntent: https://developer.apple.com/documentation/appintents/longrunningintent
- bluetoothHighQualityRecording: https://developer.apple.com/documentation/avfaudio/avaudiosession/categoryoptions-swift.struct/bluetoothhighqualityrecording
- WWDC25 "Enhance your app's audio recording capabilities": https://developer.apple.com/videos/play/wwdc2025/251/
- InfoQ summary of routing rules: https://www.infoq.com/news/2026/11/apple-siri-ai-integration/

## Siri shortcuts for phones without Apple Intelligence (built)

These are classic App Shortcuts (iOS 16+). They work on any iPhone, need "Spotr" in every phrase, and never open Spotr's microphone.

| Say | Siri asks | Spotr does |
|---|---|---|
| "Begin my workout in Spotr" | – | Starts a workout without the mic |
| "Switch exercise in Spotr" | "Which exercise?" | Same as saying "start bench press" |
| "Log a set in Spotr" | "What weight?", "How many reps?" | Logs the set and reads back the next target |
| "Same again in Spotr" | – | Repeats the last set |
| "Undo my last set in Spotr" | – | Removes the last set |
| "What's next in Spotr" | – | Exercise, sets done, rest left, next exercise |
| "Finish my workout in Spotr" | "Finish your Spotr workout?" | Finishes after you confirm |
| "Ask my coach in Spotr" | "What do you want to ask your coach?" | Coach reply (e.g. alternatives when equipment is taken) |

"Start a workout with Spotr" is unchanged and still starts hands-free mic listening.

How it connects: `native/SpotrSiriIntents.swift` → `SpotrSiri.run` in `modules/spotr-workout` (in-memory queue, `onSiriCommand` event, 12 s wait) → `useWorkoutNative` drains with `takeSiriCommand` / `completeSiriCommand` → `workoutController` runs the same text pipeline as typed commands (`handle(..., 'manual')`) → SQLite → reply string → Siri speaks it. If Spotr isn't running, the intent starts the existing headless `SpotrBackgroundWorkout` root. Weight uses the unit chosen in Spotr settings.
