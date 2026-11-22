# MVP acceptance contract

Product decisions gathered on 17 November 2026 for [issue #2](https://github.com/AvalancheTech/spotr/issues/2).
This contract defines success; it does not claim the application has passed testing.
The [pilot protocol](../testing/pilot-protocol.md) defines how evidence is collected.
These decisions supersede broader coach/export assumptions in the original backlog.

## Audience and supported operation

- Development testing: the five-person team.
- External beta: 10–20 testers first, expanding toward capacity for approximately 100
  after the first wave passes. Each tester participates for two weeks; reaching 100
  is a capacity goal, not a minimum acceptance sample.
- English only initially. Normal workouts may last up to two hours; continuous
  listening must be tested for the full two hours.
- React Native on iOS and Android. Support the latest two stable major OS releases
  on each platform at beta launch. Pin exact versions before qualification;
  a new OS release requires review rather than silently changing the test matrix.
- Starting a workout starts hands-free listening. Backgrounding or locking the
  screen must not interrupt it. Pause/end/logout stops capture and invalidates
  stale callbacks; resume starts a valid listening session. Do not promise capture
  after force-quit or reboot.

After initial online sign-in, manual and voice logging, saved routines, rest timers,
local history, corrections and undo must work without internet. Local writes persist
through app restart and synchronize after reconnection without duplication or loss.
Sync, sharing and history chat may require internet. If native offline speech cannot
meet these requirements, escalate a product scope decision; do not silently substitute
online-only recognition or foreground-only listening.

## Included and deferred scope

| Area | MVP boundary |
| --- | --- |
| Workout tracking | Strength and cardio, manual and voice logging, existing measurement/unit requirements |
| Workout tools | Rest timers, voice weight changes, supersets and saved routines |
| History | Review, corrections and undo/restore through the shared event model. Free-text workout notes are deferred |
| Sharing | Owner-controlled, read-only sharing with selected users; existing complete-history disclosure and revocation rules apply |
| Basic history chat | Summaries and comparisons of the user's recorded workouts, plus general training suggestions |
| Chat limits | No workout edits, generated personalized training-plan system, medical or nutrition advice; no broader/full coach product |
| Chat processing | Online processing of relevant workout history is permitted with a clear notice; apply provider/privacy review from #4 and #68 |
| Speech contribution | Optional, default-off structured voice-improvement metrics only. Audio clips, transcripts and exports are deferred |

Deferred exports do not waive withdrawal, retention or deletion requirements for any
contributed data that is collected. Microphone permission is separate from contribution
consent. No whole-workout ambient recording archive is permitted.

When speech is uncertain, ask for confirmation. Ambiguous commands must never silently
change workout data. Show a reviewable, editable result with undo after saving;
screen-locked operation needs usable hands-free confirmation/feedback. Manual fallback
does not count as a successful voice command in the voice metrics below.

## Measurable acceptance targets

These numerical targets are initial planning baselines, not strict or permanent
commitments. They are flexible as requirements change and feasibility testing or
pilot feedback provides evidence. The team may revise targets, coverage and pilot
sample sizes; record what changed, why and the applicable build/test revision, and
update this contract, the protocol and affected issues together. Evaluate each run
against its recorded baseline and disclose changes rather than silently relabelling
an earlier failure as a pass. Flexibility does not waive privacy, data integrity or
correct listening-stop behaviour.

Use a fixed supported-command grammar and independent expected results. A command
opportunity is one intentional, supported English instruction in the test script,
including instructions the recognizer fails to detect. Confirmation replies belong
to that opportunity; retrying the original instruction starts a separately labelled
retry, not a replacement for the failed trial.

| Measure | Definition | Pass target |
| --- | --- | --- |
| Correct final log | Opportunities whose complete final local result matches expected intent, values, units and targets, including any confirmation, divided by all opportunities | ≥95% |
| Missed commands | Opportunities producing neither an actionable response nor the intended action before the next scripted instruction, divided by all opportunities | ≤5% |
| Duplicate commands | Opportunities causing an extra committed action beyond the intended action, divided by all opportunities | ≤1% |
| Accidental saved commands | Committed actions with no corresponding intentional instruction, divided by active listening hours | ≤0.1/hour |
| Feedback latency | Time from end of the user's instruction to first actionable feedback or confirmation request, using monotonic timestamps | 95th percentile ≤2 seconds |
| Save latency | Time from end of the confirming reply to durable local commit; for commands needing no confirmation, measure from end of the original instruction | 95th percentile ≤1 second |
| Additional battery use | Battery percentage-point drop per hour with listening on minus matched workout/listening-off control | ≤10 additional percentage points/hour |
| Thermal behaviour | Physical-device observation during a continuous two-hour workout | No thermal warning or heat-related interruption |
| Pilot usability | Qualifying testers rating “Logging my workout was easy” at least 4 on a 1–5 scale, divided by all qualifying testers; missing ratings do not count as positive | ≥80% |

The command metrics cover supported tracking/control commands, including correction,
undo, timers, weight changes and supersets; chat responses are evaluated separately.
Report first-attempt correctness before clarification separately, without a separate
agreed numerical threshold. Record all failures, confirmations, retries and manual
rescues. Report latency sample counts and nonresponses alongside percentiles, so
missing feedback cannot disappear from the quality report. A wrong result repaired
by a manual edit is a failed voice trial, even if the user ultimately completes the log.

Apply technical targets separately on iOS and Android and report results by OS major,
device/headset and foreground/background/locked and online/offline condition. An
aggregate pass cannot excuse a reproducible failure in a supported condition.
Battery is incremental use, not a promise of total device battery drain.

## Device coverage and evidence dependencies

Current team access: five iPhones, all iPhone 14 or newer and reported to be on current
software, AirPods, and Sony WH-1000XM5 headphones. Under
[#19](https://github.com/AvalancheTech/spotr/issues/19), the owner accepted a
[cohort-level inventory](../mobile/device-matrix.md); an exact per-person model or
firmware register is not required. Android uses emulator/simulation testing initially;
no physical phone is available now, and a Samsung phone will be acquired later for
physical follow-up. Hardware purchase and live outcomes are not #19 completion gates.

Emulators may supply functional evidence. Physical devices are required to accept
microphone/background/locked-screen operation, Bluetooth routing, battery and thermal
behaviour on both platforms, as already required by #19 and the roadmap. Android
physical-device evidence remains an external-beta readiness blocker, not a blocker
to documenting this contract. The matrix must cover both supported OS majors per
platform, built-in microphones, AirPods on iOS and a representative supported Bluetooth
route on Android. Record unsupported combinations explicitly before recruitment.
The [native requirements](../mobile/permissions-and-background.md) define the
implementation/test handoff; closing the inventory does not accept physical audio proof.

## Pilot and release gates

- Each qualifying external tester completes at least three workouts within two weeks,
  including at least one offline workout and one background/screen-locked session
  (these conditions may occur in the same workout).
- At least ten qualifying external testers are needed to accept the initial wave
  and expand toward 100. Collect evidence from both target platforms; iPhone-only
  results cannot qualify Android.
- The agreed voice, latency, battery, thermal and usability targets must pass using
  the protocol. Results are observed rates, not a claim of a statistical guarantee.
- No unresolved data loss, privacy breach, duplicate-sync or listening-stop failures.
  Silent background capture gaps or data access after revocation block release under
  the existing roadmap rules.
- Exercise all included features and the chat boundaries; attach failures and verified
  fixes. Defer exports explicitly in downstream planning, not as an untested failure.

## Handoffs and acceptance of this foundation

#19 pins the device/OS matrix; #20 proves native listening; #23–#26 use this contract
for corpus, recognition, grammar and calibration; #68–#71 implement the bounded chat;
#72 instruments these metrics; #76 and #78 supply physical-device/soak evidence;
#79–#81 execute and review the pilot. #67's export deliverable is deferred; its remaining
reviewed-example work, if needed for evaluation, must follow the consent/privacy rules.

Accept #2 when these documents and definitions are reviewed and linked in its PR,
and the downstream scope changes are reflected in the roadmap/blockers. Passing the
future pilot or acquiring every device is not required to accept this foundation.
Record the reviewer, PR and accepted document revision in GitHub; do not claim future
application checks have run. Changes to these flexible baselines or scope require a
recorded team/product decision and corresponding updates to the protocol and affected issues.
