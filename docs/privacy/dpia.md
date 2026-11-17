# Data protection impact assessment: Spotr MVP

Owner issue: [#4 MVP-005](https://github.com/AvalancheTech/spotr/issues/4). Status: **draft, awaiting
review**. Framework: UK GDPR Art. 35 and the ICO DPIA template structure. Audience: the
five-person team pilot, then a 10–20 tester external beta (16+), expanding toward about 100.

This is an engineering DPIA prepared by the team. It is not legal advice. Have a qualified
reviewer read it before the external beta (see [Review findings](#review-findings)).

## 1. Why a DPIA is needed

These ICO "likely high risk" indicators apply:

- **Innovative technology:** continuous speech capture in a public space (a gym), including
  while the screen is locked or the app is in the background.
- **Data that may be special category:** user-written notes, and AI inferences from workout history.
- **Invisible processing of non-users:** bystanders' speech can reach the microphone.
- **AI processing:** an LLM summarises workout history.

## 2. Processing description

See the [data inventory](data-inventory.md) for each data item, its lawful basis and where
it is stored. In summary:

1. **Logging:** workout events are written to phone SQLite and replicated to Postgres. A
   user can record on several devices offline.
2. **Listening:** starting a workout opens a native audio session. Audio passes through an
   in-memory buffer. Speech activity detection segments candidate utterances, which go to
   the recogniser and then to the deterministic parser
   ([#47](https://github.com/AvalancheTech/spotr/issues/47)–[#50](https://github.com/AvalancheTech/spotr/issues/50)).
   Accepted commands become events. Audio is not stored unless (4) applies.
3. **Sharing:** the owner grants selected existing users read-only access to a stream's
   **complete event history**. Access is online only and can be revoked.
4. **STT contribution (optional):** with `metadata` consent, metadata about a command is
   uploaded. With `raw` consent, the bounded command clip is uploaded as well. The database
   enforces expiry at 12 months for metadata and 90 days for audio.
5. **AI history chat (optional):** relevant owned workout history and the question are sent
   to an LLM provider. The response is shown. Spotr stores no chat transcript server-side.

## 3. Necessity and proportionality

- **Continuous listening is the product's core.** Hands-free logging during sets is the MVP
  hypothesis ([acceptance](../product/mvp-acceptance.md)). It is limited to an
  **active workout the user started**, and it stops on pause, end, sign-out or interruption.
- **Data minimisation:** recognition runs on the device where #24 allows. Audio is held only
  in a bounded buffer. Events keep operations, not transcripts. The MVP has no physiological
  fields. Chat sends only the history it needs, without notes by default.
- **Choice:** contribution and chat are separate opt-ins, default off. Refusing them never
  degrades logging. Microphone permission is requested on first workout start, explained
  in-app. Manual logging works without it.
- **Data subject rights:** see [retention and erasure](retention-and-erasure.md#data-subject-rights).

## Risk register

Likelihood (L) and severity (S) are rated 1–3 (low, medium, high). Residual risk is the rating
after mitigations. Each mitigation names the issue that implements or verifies it.

| ID | Risk | L | S | Mitigations (owner) | Residual |
| --- | --- | --- | --- | --- | --- |
| R1 | **Bystander speech captured.** Other gym users' conversations are recognised, retained or uploaded | 3 | 2 | Audio in memory only; only segments the parser turns into a command candidate reach anything persistent; contribution clips limited to that candidate segment (≤10 s total, ≤0.5 s pre-roll, no post-roll beyond the speech end); reviewers delete any clip containing another identifiable voice and record it; no whole-workout archive ([#47](https://github.com/AvalancheTech/spotr/issues/47), [#64](https://github.com/AvalancheTech/spotr/issues/64), [#76](https://github.com/AvalancheTech/spotr/issues/76)) | Low |
| R2 | **Listening continues after the user thinks it stopped** (stale session, late callback, background) | 2 | 3 | OS microphone indicator plus an in-app listening banner; Android foreground-service notification with pause/end actions; pause/end/sign-out releases the audio session and invalidates callbacks ([#58](https://github.com/AvalancheTech/spotr/issues/58), [#20](https://github.com/AvalancheTech/spotr/issues/20)); two-hour soak test ([#76](https://github.com/AvalancheTech/spotr/issues/76)) | Low |
| R3 | **Accidental commands** change workout data | 2 | 2 | Confirmation for low-confidence or implausible commands; reviewable result with undo; ≤0.1/hour target ([#50](https://github.com/AvalancheTech/spotr/issues/50), [#76](https://github.com/AvalancheTech/spotr/issues/76)) | Low |
| R4 | **Contribution retained without valid consent** (offline stale client, withdrawn consent) | 2 | 3 | Server locks and rechecks consent at upload; device persists clips only after server-confirmed consent; withdrawal deletes samples in the same transaction (DB-tested); the deletion outbox survives erasure ([#63](https://github.com/AvalancheTech/spotr/issues/63)–[#65](https://github.com/AvalancheTech/spotr/issues/65)) | Low |
| R5 | **Over-sharing:** a recipient sees old notes and corrections the owner forgot about | 2 | 2 | The share sheet states that the complete history, including notes and past corrections, is shared; private by default; no public links; online-only viewing; revocation ([#61](https://github.com/AvalancheTech/spotr/issues/61), [#62](https://github.com/AvalancheTech/spotr/issues/62)) | Low |
| R6 | **Revocation can't erase what a recipient already saw** (screenshots, cache) | 2 | 1 | V1 doesn't persist shared streams in local storage; the notice states this limit | Accepted |
| R7 | **Voice or private data leaks through shares, logs or analytics** | 1 | 3 | RLS hides voice tables from clients; log/analytics scrubbing; contract tests reject transcripts in events ([#61](https://github.com/AvalancheTech/spotr/issues/61), [#72](https://github.com/AvalancheTech/spotr/issues/72), [#77](https://github.com/AvalancheTech/spotr/issues/77)) | Low |
| R8 | **LLM provider retains or trains on workout history, or the chat infers health conditions** | 2 | 2 | Explicit opt-in consent; notes excluded by default; provider chosen for no training and minimal retention; no medical advice (scope in #68); send only the relevant history window ([#68](https://github.com/AvalancheTech/spotr/issues/68)–[#71](https://github.com/AvalancheTech/spotr/issues/71)) | Medium until provider terms are recorded |
| R9 | **Cloud STT sends live audio off the device** | 2 | 2 | Prefer on-device recognition. If #24 picks cloud, update the inventory, notices (new version) and this DPIA before the team pilot | Depends on #24 |
| R10 | **Erasure incomplete** (backups, object storage, device caches, provider identity) | 2 | 2 | Ordered erasure procedure; 35-day backup expiry with erasure replay; device purge on sign-out and revocation ([#66](https://github.com/AvalancheTech/spotr/issues/66), [#75](https://github.com/AvalancheTech/spotr/issues/75)) | Low |
| R11 | **Training withdrawal can't undo a trained model** | 1 | 2 | Exports deferred in the MVP; no model training on contributions in the MVP; the notice states the limit; lineage design required before any training pipeline | Low |
| R12 | **Under-16 users join** | 1 | 2 | Age confirmation at tester enrolment and sign-up; delete the account if an under-16 user is found | Low |
| R13 | **Lost or stolen phone exposes local history** | 2 | 1 | OS-level encryption at rest; remote device revocation purges the cache on next contact; no voice data stored locally by default | Low |
| R14 | **International transfers to processors without safeguards** | 2 | 2 | Record the transfer mechanism for every processor before it receives data ([inventory](data-inventory.md#processors-to-be-chosen-and-recorded-here)) | Low once recorded |

## 4. Listening behaviour requirements

These are the requirements behind R1–R3. The listening notice
([v1](consent-notices/v1.md#n2-microphone-and-hands-free-listening)) explains them to users.

| State | Microphone | Visible indicators | Exit |
| --- | --- | --- | --- |
| No active workout | Closed | None | — |
| Active workout, foreground | Open | OS indicator; in-app "Listening" banner with Pause | Pause, End, Sign out |
| Active workout, background or locked | Open | OS indicator. iOS: background-audio session indicator. Android: ongoing foreground-service notification "Spotr is listening for workout commands" with Pause/End | Notification actions, return to app |
| Paused | Closed (session released) | "Paused" banner/notification, no microphone indicator | Resume opens a **new** session |
| Interrupted (call, other audio, permission revoked, process killed) | Closed | "Listening stopped" status at next opportunity; no claim of continuous capture | User resumes |
| Workout ended / signed out | Closed; late callbacks discarded | None | — |

If Android notification permission is denied, the foreground-service notice may appear only in
Task Manager. The in-app banner and the OS microphone indicator then remain the indicators.
Test this separately ([native permissions](../mobile/permissions-and-background.md)).

Feedback while locked (earcons, spoken confirmation) must not read out notes or history.

## 5. Consultation

- Team: reviewed in the MVP-005 PR.
- Testers: feedback on notice clarity collected during the team pilot ([#79](https://github.com/AvalancheTech/spotr/issues/79)).
- ICO prior consultation: **not required** while every residual risk stays at medium or lower.
  Reassess if R8 or R9 stays high.

## Review findings

Record each review before the external beta. Don't mark a row done without a PR or comment link.

| Date | Reviewer | Scope | Findings | Outcome / link |
| --- | --- | --- | --- | --- |
| — | **TODO** (independent of author) | Full DPIA, notices, inventory | — | — |
| — | **TODO** | Processor terms (#24, #68, #74) | — | — |
| — | **TODO** | Pre-external-beta sign-off | — | — |

Sign-off: **TODO: privacy lead name, date**. The next review is due before external beta, on any
new data category, processor or listening change, and at least every 12 months.
