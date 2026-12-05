# iOS locked workout sessions

The workout provider owns the recording session. Call the native hook outside
route lifecycle so locking the screen does not stop a hands-free session:

```ts
import { useWorkoutNative } from './native/useWorkoutNative';

useWorkoutNative({
  state, phase, listeningSessionStarted,
  shortcutReady: Boolean(workout && preferences?.onboarded),
  stopListening: endVoice,
  onStartWorkoutIntent,
});
```

Pass an explicit hands-free session flag, not merely “hands-free enabled” or a route
being open. Clear it on stop, close, or connection failure. The shortcut callback
starts an inactive workout through the domain commands. If listening is already
configured for this app session, it opens Voice and starts hands-free listening
subject to the normal permission checks. Cloud consent and the tester token are
session-only: on a cold start, or if cloud voice is not configured, the shortcut
opens Settings instead of starting the microphone. It never bypasses onboarding,
device unlock, or cloud consent.

On iOS, a recording already started by the user can continue under the lock screen
during an active workout. Spotr's PCM audio session uses play-and-record with HFP
and audio mixing; the recorder's native engine handles route changes and
system-permitted interruption recovery. Recording cannot continue after shutdown,
force-quit, or iOS suspension, and may not resume after an interruption. Expo Go
and the PWA do not include the native integration.

Each ElevenLabs realtime connection lasts at most **300 seconds (five minutes)**,
even while locked. The proxy sets this per-session duration when issuing a
single-use token; it is separate from the token's 15-minute use window. If the
connection ends and Spotr cannot renew it, capture and the listening activity
stop. Reopen the app and start listening again to reconnect.

## Local development and signing

Build a native app (not Expo Go). Set `SPOTR_IOS_ENABLE_LIVE_ACTIVITY=1` during
iOS prebuild to include the WidgetKit extension, including for the simulator.
Use a clean prebuild when changing that flag. If unset, the widget target and
`NSSupportsLiveActivities` are omitted, so the current app-only signing path can
still archive an app without the widget.

To distribute the extension, register **com.sportter.com.LiveActivity** on team
**DNP3J4YTXL** and obtain a matching App Store distribution provisioning profile
with the Apple Distribution signing identity. The existing
`DNP3J4YTXL.com.sportter.com` profile only signs the main app. A signed archive and
export including the extension must provision both targets, not just the main app.

On a supported iPhone, add the **Spotr → Start workout** action in Shortcuts or
say “Start a workout with Spotr” to Siri. On an iPhone with an Action Button,
assign that shortcut in **Settings → Action Button → Shortcut**. The action
opens Spotr; iOS can require unlocking first.
