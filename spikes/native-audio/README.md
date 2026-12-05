# Native audio spike (MVP-065)

Throwaway app for [#20](https://github.com/AvalancheTech/spotr/issues/20) that proves workout-long
microphone capture survives background and locked-screen use. The decision, lifecycle contract,
pass/fail gate and evidence live in [ADR 003](../../docs/decisions/003-native-audio.md).

It has its own bundle ID (`com.avalanchetech.spotr.audiospike`), so the product app gets no
microphone permission or background mode from this work. **It saves no audio.** Each buffer is reduced
to a level and discarded.

## Run

```sh
pnpm install                     # from the repo root
cd spikes/native-audio
pnpm exec expo prebuild          # generates ios/ and android/ (git-ignored)
pnpm ios                         # simulator, with Metro
pnpm ios:device                  # Release build on a cabled iPhone (set your signing team in Xcode first)
pnpm android                     # emulator/device, needs the Android SDK
pnpm test && pnpm typecheck      # session-gate unit tests and types
```

On a Mac, the first simulator start triggers a macOS prompt to let **Simulator** use the microphone.
Allow it **before** tapping Start, or CoreAudio may abort the app (ADR 003, risk R1).

### Installing on your own iPhone (free Apple ID works)

A free Apple ID "Personal Team" is enough. The app expires after 7 days; rebuild to renew it. The
build issues we hit on 24 November 2026, and the command that avoids all of them:

1. Xcode → Settings → Accounts → add your Apple ID. Then **quit Xcode**: an open workspace locks the
   project, and command-line builds hang at "Planning build".
2. Set your team for **both** Debug and Release (Signing & Capabilities → *All* configurations).
   Otherwise you get "Signing … requires a development team".
3. Build with Xcode's own command, so it may create the provisioning profile (`expo run:ios` fails
   with "No profiles … were found"). Turn off user-script sandboxing, which otherwise blocks the
   Release JS-bundling script. Keep DerivedData **outside an iCloud-synced Desktop/Documents**, or
   codesign fails with "resource fork, Finder information, or similar detritus not allowed":

   ```sh
   cd spikes/native-audio/ios
   xcodebuild -workspace SpotrAudioSpike.xcworkspace -scheme SpotrAudioSpike -configuration Release \
     -destination 'id=<device UDID from `xcrun xctrace list devices`>' \
     -derivedDataPath "$HOME/Library/Developer/Xcode/DerivedData/SpotrAudioSpike-device" \
     -allowProvisioningUpdates ENABLE_USER_SCRIPT_SANDBOXING=NO build
   xcrun devicectl device install app --device <UDID> \
     "$HOME/Library/Developer/Xcode/DerivedData/SpotrAudioSpike-device/Build/Products/Release-iphoneos/SpotrAudioSpike.app"
   ```
4. On the phone: Settings → General → VPN & Device Management → trust your Apple ID → open the app.

## Device test script (one run per phone, OS major and mic route)

Record the build commit, iPhone model, iOS version, and route (built-in, AirPods, WH-1000XM5). Don't record
the phone's name or serial number.

1. Fresh install → Start workout → allow the microphone. *(Android: also answer the notification prompt;
   repeat one run with notifications denied.)*
2. Run the **stale-callback test** → expect `native staleDropped>=1, synthetic delivered=0`. Then
   **Resume (new session)**.
3. Lock the phone within a minute. Leave it locked for **2 hours** in a normal room or gym. About every
   10 minutes, say a short phrase ("bench eighty for eight"). Note the times.
4. During the run, do one of each:
   - take an incoming call
   - trigger Siri / the Assistant
   - start and stop music
   - disconnect and reconnect the headset (headset runs)
5. Unlock → note elapsed, coverage, gaps / max gap, stalls, interruptions, speech segments delivered while
   locked, battery and thermal → **End**.
6. Force-quit during a second short session → check that the mic indicator goes off and nothing resumes
   on relaunch.
7. Collect the evidence file:
   - **iOS:** Files app → On My iPhone → Spotr Audio Spike → `audio-probe/*.jsonl`
   - **Android:** `adb pull /sdcard/Android/data/com.avalanchetech.spotr.audiospike/files/audio-probe`

   Attach it to #20 together with the **Share summary** output.

The log contains timings, levels, lifecycle states and port types only. Skim it before sharing anyway.
