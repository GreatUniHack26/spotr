# MVP test and pilot protocol

Companion to the [acceptance contract](../product/mvp-acceptance.md) for
[issue #2](https://github.com/AvalancheTech/spotr/issues/2), recorded 17 November 2026.
The targets are flexible initial baselines, not strict or permanent commitments;
no measurement results exist yet. Revise them as requirements change or test evidence
emerges, recording the reason and applicable revision in the acceptance contract,
this protocol and affected issues. Report each run against its recorded baseline.
The minimum evidence counts below are the initial protocol design for team review,
not additional user-promised performance targets.

## Preparation and ownership

The five-person team develops and runs controlled tests before external recruitment.
Assign a test coordinator and an independent result reviewer; names are not yet assigned.
For representative validation runs, record the build/commit, grammar and corpus
revisions, recognition configuration, OS version, phone cohort/headset type,
permissions, and online/offline state. The #19 owner decision does not require a
per-person exact model/firmware register; collect extra hardware detail only when
useful for reproduction. Use the [device matrix](../mobile/device-matrix.md).
Pin the latest two stable OS majors per platform at beta launch through #19.

Use disposable accounts/data and the privacy requirements from #4. Explain microphone
use, online chat processing, read-only sharing and any optional contribution choices.
Do not require contribution consent to participate. Test speech must be consented;
use reviewed fixtures or live observation without retaining ambient conversations.
Store pseudonymous counts/timings and access-controlled evidence; exclude raw audio,
transcripts and workout content from routine logs. Retention and access rules are
owned by #4. No speech-improvement dataset exports are part of this MVP.

## Controlled command evaluation

1. Freeze a held-out English command set with expected actions, units, values and
   targets before calibration is finalized. Cover strength/cardio, timers, weight
   changes, supersets, corrections, undo and ambiguity/confirmation. Keep tuning
   examples separate from acceptance examples and label intentional retries.
2. Collect at least 200 supported command opportunities per platform, with at least
   50 in each cell of online/foreground, offline/foreground, online/locked-background
   and offline/locked-background. These are initial minimums; expand any cell that
   exposes a failure rather than masking it with easier trials.
3. Distribute trials across both supported OS majors and built-in/Bluetooth microphones,
   multiple English speakers and realistic gym noise/music. Include accents represented
   by the testers. Record exact noise conditions; do not generalize to untested languages.
4. Compare committed local state to the expected result. Record response, confirmation,
   correctness, missed/duplicate status, retries, manual rescues and monotonic timing.
   Use the contract's denominators; report rates per platform and condition. Report
   nearest-rank p95 latency with sample sizes and nonresponse counts.
5. Measure accidental commands over at least 30 active listening hours per platform,
   including command-free intervals, music, unrelated conversation and background/lock.
   Count every unintended committed action, even one later undone; report count/hours.
   These observed rates do not establish a population confidence bound.

An instruction requiring confirmation may count as correct when that confirmation
produces the expected result. Manual correction cannot rescue its voice score.
Ambiguous input must not silently commit. No response is a miss; wrong responses are
incorrect even when not classified as missed. The categories need not sum to 100%.

## Device, endurance and offline checks

Use physical iOS and Android devices for the microphone, Bluetooth, background,
battery and thermal gate. Android emulators can run functional checks but cannot
complete this evidence. A physical Android device still needs to be sourced.

- For each supported OS major on each platform, run a continuous two-hour workout
  with screen lock/background transitions, online/offline transitions, local persistence
  and route changes. Record capture gaps and recognition recovery, not only UI state.
- Verify start, pause, resume, end and logout. Pause/end/logout must release capture
  and prevent late recognition callbacks from writing. Test interruptions and permission
  denial/revocation, and clearly communicate when listening cannot continue.
- Test the inventoried AirPods/Sony routes and built-in microphones as applicable.
  Check music coexistence, disconnection/reconnection and hands-free feedback.
- For battery comparisons, use matched two-hour listening-on and listening-off
  workouts on the same device, OS and headset route. Hold brightness, music/network
  activity, workload and starting battery/temperature conditions comparable; do not
  charge during the run. Record battery health and run order. Repeat each pair twice
  and report each pair plus its mean; investigate failures rather than averaging
  away a reproducible unsupported condition.
- Compute incremental drain as `(on percentage-point drop - off drop) / hours`.
  Record thermal warnings and any heat-related interruption in every endurance run.
- In airplane mode after initial sign-in, complete logging, routines, timers, history,
  correction and undo through voice and manual paths. Restart, verify persisted local
  results, reconnect and check convergence without duplicates/loss. Chat/sharing may
  state that internet is required; they must not disrupt the local workout.

## Feature and chat review

Use scripted scenarios for routines, supersets, timers, correction/undo and read-only
sharing. Include authorized and unauthorized users, revocation and reconnection.
Recipients must not gain write access or private speech data.

For basic chat, compare summaries/comparisons against seeded workout history; test
empty history, missing data and another user's history. Exercise general training
suggestions and requests for edits, medical/nutrition advice or a full personalized
training plan. Verify the agreed boundaries, truthful treatment of missing history,
processing notice and online failure behaviour. Record reviewed examples and findings
under #68–#71; no numerical chat-accuracy target was agreed in #2.

## External pilot sequence

1. Complete team testing and release-readiness evidence before inviting external users.
   Both platforms' device requirements and technical targets must pass; do not use the
   emulator as a waiver for Android hardware evidence.
2. Invite 10–20 testers for two weeks each. Recruit across both platforms and record
   device eligibility. Each tester must complete at least three workouts, including
   an offline workout and a locked/background session, to qualify.
3. Record enrolled/started/qualified/withdrawn counts and reasons for attrition. Report
   command metrics separately from completion and satisfaction; do not discard failed
   sessions because their tester did not qualify.
4. Ask “Logging my workout was easy” on a 1–5 scale (1 strongly disagree, 5 strongly
   agree). At least 80% of all qualifying testers must answer 4 or 5. Missing responses
   stay in the denominator. Collect free-text problems without private routine logging.
5. Review at least ten qualifying testers, all technical targets and every open blocker
   before expanding toward approximately 100 users. Keep two weeks per tester for
   subsequent waves; rerun affected checks after fixes or recognition changes.

The two-hour endurance runs are controlled evidence, not a requirement that every
external tester exercise for two hours. Pilot sessions supplement the controlled
benchmarks; do not merge different builds or changing command sets into one score.

## Evidence report and decision

Publish an access-appropriate report linking the immutable build/configuration and
corpus revisions, matrix coverage, command counts/rates, accidental counts/hours,
latency percentiles/sample sizes, matched battery runs, thermal outcomes, feature/chat
reviews, pilot participation and usability denominator. Keep identifiable/private
attachments out of public issue text.

Record every failed/skipped check and untested combination. A skip is not a pass.
Attach reproduction steps, issue links and retest evidence for fixes. No unresolved
data loss, privacy breach, duplicate-sync, listening-stop failure or silent background
capture gap may pass. A repeatable failure in supported conditions must be fixed
or receive an explicit product scope change before release.

Under #81, the coordinator and reviewer record go/no-go against every acceptance
target and hand off operational follow-up. This protocol does not itself certify
the app, approve privacy notices or close any later implementation/release issue.
