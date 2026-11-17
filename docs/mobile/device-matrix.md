# Device inventory and test coverage

Planning inventory for [#19](https://github.com/AvalancheTech/spotr/issues/19),
updated 17 November 2026. The owner confirmed that cohort-level inventory is enough:
no per-person model, serial number or headset firmware collection is required now.
This replaces the earlier request for an exact five-person hardware list.

## Available hardware and planned coverage

| Item | Confirmed inventory | Use now | Remaining validation |
| --- | --- | --- | --- |
| Team iPhones | Five phones, all iPhone 14 or newer; team reports current iOS software | iOS development and later representative on-device audio checks | Compatibility and audio behaviour are not established by ownership |
| AirPods | Available; generation not required for this planning inventory | Representative Apple Bluetooth input/output route | Actual selected microphone, disconnect/reconnect, feedback and music coexistence |
| Sony headphones | WH-1000XM5 over-ear headphones, confirmed by owner | Representative non-Apple Bluetooth route on iOS | Input profile, music/feedback and route changes |
| Physical Android | None currently available | Not required to finish #19 or begin emulator work | Acquire a Samsung phone later for real audio/Bluetooth/endurance evidence; model remains open |
| Android emulation | Emulator/simulation is the agreed initial Android test method | Permission/service/UI/state/persistence checks when configured | No local AVD or system image was configured at inventory time; do not describe planned tests as executed |

No inventory purchase, device upgrade/downgrade, pairing change or audio recording was
performed by this task. Detailed model/OS/headset information can be recorded for a
specific future test run or bug reproduction when useful; it is not an upfront gate
for each of the five people. Do not commit names, device identifiers or serial numbers.

## OS support targets

The policy remains the latest two stable major releases at beta launch. As of this
inventory, plan for **iOS 26.x and 27.x**, with **iOS 26.0** as the product minimum,
and **Android 16/API 36 and Android 17/API 37**, with **API 36** as the product minimum.
These are intended support targets, not completed compatibility certification.
Apple's [release listing](https://support.apple.com/en-us/100100) establishes the
current iOS major families; Google's [Android 17 overview](https://developer.android.com/about/versions/17)
and [API mapping](https://developer.android.com/about/versions/17/summary) identify
the current Android family. Recheck the two-major window and pin test patch versions
at beta freeze; record changes with the [acceptance contract](../product/mvp-acceptance.md).

The #3 scaffold currently generates lower compiler defaults (iOS deployment 16.4,
Android minSdk 24), with Android targetSdk 36 and compileSdk 37. Those defaults do
not broaden product support. Align the app's distribution minimums with this policy
before tester distribution under #40/#74. Do not change generated projects by hand.

## Local tooling observation

Read-only inventory was performed using XcodeBuildMCP's simulator list, Xcode
`devicectl` device metadata, `adb devices -l` and `avdmanager list avd`:

- Six available iOS simulator instances on iOS 26.5, all shut down. Simulators are
  development resources, not six additional team phones.
- Xcode reported paired iPhone metadata on iOS 27.2/27.2.1. This is tooling metadata,
  not a physical inspection or proof of audio/deployment readiness. Identifiers and
  personal device names are intentionally excluded.
- No Android device/emulator attached, no configured AVD, and no installed Android
  system image. SDK Platform 37.0/build tooling exists from #3. An SDK installation
  alone is not an emulator or an Android runtime test.
- #3 already produced native iOS/Android build artifacts. Its [build evidence](../development.md#verification-evidence)
  is historical compile evidence, not a microphone/background test result.

## Small representative test matrix

Use representative available phones and both intended OS families; do not require
all five people to run every combination. Add combinations only when failures,
platform differences or beta coverage justify them. All rows below are **planned,
not run**; the current app has no native listening implementation.

| Environment | Route | Initial checks | Later physical acceptance |
| --- | --- | --- | --- |
| iOS simulator, 26.x and 27.x when available | Simulated/host input | Permission-state UI, lifecycle simulation, local persistence, stale-callback fixtures | Cannot qualify phone Bluetooth, battery, thermals or locked microphone reliability |
| Representative iPhone 14+ on each supported iOS major | Built-in microphone | On-device spike under #20 | Live foreground/background/lock, offline speech and two-hour session |
| Representative iPhone 14+ | AirPods, then WH-1000XM5 | Route/feedback/music checks under #20/#51 | Confirm actual input, interruption and reconnect behaviour |
| Android emulator, API 36 and 37 | Host microphone where supported, otherwise fixtures | Manifest/runtime permissions, foreground service/notification states, offline/persistence and stop/pause tests | Host/simulation results do not certify a real phone or headset |
| Samsung phone acquired later, with supported OS coverage | Built-in microphone and WH-1000XM5 or other available Bluetooth headset | Physical follow-up when hardware is available | Real microphone/background/lock, routing, power management, offline model and endurance checks |

## Scenario checklist and evidence handoff

Each scenario must be reported as passed, failed, simulated, not run or unavailable.
For live runs, record build revision, OS version, representative device/headset and
actual input/output route; collect firmware only if needed to reproduce a problem.
Use pseudonymous test labels, not a personal device register.

| Scenario | Required observation | Owning work |
| --- | --- | --- |
| Permission grant, denial, revocation | No capture before grant; honest unavailable/manual mode; safe recovery through Settings | #20, #47, #58 |
| Start, background, screen lock, resume | Meaningful audio/commands survive the transition; no silent recording gaps | #20, #58, #76 |
| Pause/end/logout and stale results | Capture released; late callbacks cannot write or restart listening | #20, #58, #59 |
| Headset/music/interruption | Verify selected input, feedback audibility, route changes and recovery without silently taking over music | #20, #51 |
| Offline and local persistence | English assets ready before going offline; accepted commands persist/reopen without a network | #20, #24, #35, #41 |
| Android service/notification controls | Foreground start, accurate ongoing state, notification denial/stop behaviour; no forbidden background restart | #20, #58 |
| Two-hour endurance | Real-device battery, thermal and false-command measures from the acceptance contract | #76, #78 |

The initial Android emulator work may proceed without acquiring a phone. Physical
Android evidence is deferred to the later audio/release gates, not waived or labelled
as passed by simulation. #20 cannot claim its physical-device proof, and the Android
external beta cannot claim readiness, until that follow-up is completed. This is
consistent with acquiring the Samsung later rather than making it a foundation
inventory prerequisite.

## Completion boundary for #19

Accept the cohort inventory, intended OS minimums, [native requirements](permissions-and-background.md)
and scenario/hardware-gap handoff. Per the owner's clarification, exact model/firmware
collection and live audio outcomes are not prerequisites to close this planning issue.
#20 and later validation issues retain their evidence requirements; no listening
capability, on-device result or universal iPhone compatibility is accepted here.
