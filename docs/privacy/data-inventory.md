# Spotr data inventory (MVP)

Owner issue: [#4 MVP-005](https://github.com/AvalancheTech/spotr/issues/4). Status: **draft for
team review, 17 November 2026**. Jurisdiction: **UK GDPR, Data Protection Act 2018 and PECR**.
Testers must be **16 or older**. This inventory describes what the MVP is designed to process.
It does not show that any of it has been built or tested.

Related: [DPIA](dpia.md) · [notices v1](consent-notices/v1.md) ·
[retention and erasure](retention-and-erasure.md) · [data model](../data-model.md) ·
[acceptance contract](../product/mvp-acceptance.md)

## Controller

| Field | Value |
| --- | --- |
| Controller legal entity | **TODO: legal entity name and registered address** |
| Privacy contact | **TODO: monitored privacy mailbox** |
| ICO registration / fee | **TODO: confirm whether the data protection fee applies** |
| DPO | Not required for the MVP pilot (no large-scale special-category processing). Name a privacy lead: **TODO** |

The external beta must not open until every TODO in this table is filled. Team-only testing
with the five developers' own disposable accounts may go ahead.

## Classification decisions

These follow the ICO's position that fitness data is not automatically health data. It
becomes health data when it reveals health status or is used to infer it (see the
ICO IoT guidance in [Sources](#sources)). This matches how Hevy's current policy (Nov 2026)
separates ordinary workout records from health data.

1. **Workout logs are ordinary personal data.** This covers exercises, sets, reps, weight
   lifted, RPE/RIR, cardio distance/duration, rest, routines and units. They are processed
   under **Art. 6(1)(b), contract**, to provide the logging service. Spotr does not score,
   diagnose or infer health from them.
2. **The MVP collects no physiological measurements.** That means no body weight, height, BMI,
   heart rate, calories, injuries or HealthKit/Health Connect integration. Bodyweight sets
   do not record body weight ([data model](../data-model.md)). Adding any of these is a DPIA
   change, with explicit consent under Art. 9(2)(a) for each purpose, as Hevy does for heart
   rate and injuries.
3. **Free-text notes may contain health information** that the user volunteers, such as
   "knee pain". Spotr stores, syncs and displays them as written and never analyses them.
   The AI chat excludes them by default; see (4).
4. **AI history chat** may produce inferences about training and recovery. It runs only with
   **separate, explicit, opt-in consent** (Art. 6(1)(a) and Art. 9(2)(a)). Refusing it
   leaves logging fully usable.
5. **Voice is not biometric special-category data.** Spotr does not use voice to identify
   anyone. Recognition audio is processed only to turn speech into commands. If speaker
   identification is ever added, it needs a new DPIA.
6. **STT-improvement contributions** use **consent** (Art. 6(1)(a)), are off by default,
   come in two levels (`metadata`, `raw`) and can be withdrawn at any time.

## Inventory

Location key: **D** = phone SQLite/memory, **S** = Spotr server (Postgres/object storage),
**P** = third-party processor (still to be chosen).

| # | Data | Subjects | Source | Purpose | Lawful basis | Where | Retention ([details](retention-and-erasure.md)) | Shared with |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Auth identity: provider issuer and subject, email from the provider | Users | Sign-in provider | Sign-in and account recovery | 6(1)(b) | S, P (auth) | Life of account | Auth provider (TBD, [#39](https://github.com/AvalancheTech/spotr/issues/39)) |
| 2 | User ID, display name | Users | User | Account, sharing recipient lookup | 6(1)(b) | D, S | Life of account | Share recipients see display name |
| 3 | Device ID, label, revocation, sequence counters | Users | App | Sync integrity, session revocation | 6(1)(b) | D, S | Life of account. Revoked-device rows are kept until account erasure | — |
| 4 | Preferences (units, settings) | Users | User | Display | 6(1)(b) | D, S | Life of account | — |
| 5 | Workout and routine events: exercises, measurements, timers, groups, notes, corrections, undo history | Users | User, manual and voice | Core logging, history, sync | 6(1)(b) | D, S | Until the user deletes the stream or account | Selected share recipients (read-only, **complete history**) |
| 6 | Custom exercises, aliases, measurement definitions | Users | User | Logging and parsing | 6(1)(b) | D, S | Until deleted or account erasure | Not exposed to share recipients (names are snapshotted in events) |
| 7 | Share grants (stream, recipient, revoked_at) | Owner, recipient | Owner | Read-only sharing | 6(1)(b) | S | Until revoked plus account erasure | — |
| 8 | **Live recognition audio** (in-memory ring buffer, segmented speech) | User **and bystanders** | Microphone during an active workout | Recognise voice commands | User: 6(1)(b). Bystanders: 6(1)(f) legitimate interests, kept to a minimum ([DPIA R1](dpia.md#risk-register)) | D (memory only). P if [#24](https://github.com/AvalancheTech/spotr/issues/24) chooses cloud STT | **Not persisted.** Discarded after recognition, pause, end or sign-out | Cloud STT provider only if selected, under its processor terms |
| 9 | Recognition result for a command (transcript, confidence, parsed ops) | User | Recogniser | Show confirmation, then commit an event | 6(1)(b) | D (memory) | Discarded after commit/reject. The event stores only operations and `review_state` | — |
| 10 | STT contribution **metadata** ([schema](../../database/contracts/voice-metadata-v1.schema.json)) | User (bystander words possible in transcript) | App, with consent | Evaluate and improve STT | 6(1)(a) | S | **≤12 months** (DB-enforced), deleted on withdrawal | Internal reviewers only. Training exports deferred |
| 11 | STT contribution **audio clip** (bounded command clip) | User, possibly a bystander's voice | App, with `raw` consent | Evaluate and improve STT | 6(1)(a). Bystanders: 6(1)(f) with clip bounding and review deletion | S (private encrypted object store) | **≤90 days** (DB-enforced), deleted on withdrawal | Internal reviewers only |
| 12 | Voice consent records (level, notice version, timestamps) | Users | Server | Prove and enforce consent | 6(1)(c) accountability, 6(1)(f) | S | Life of account (needed to prove past consent). See retention doc | — |
| 13 | AI chat request context: selected workout history and the user's question | User | User + D/S history | History summaries and general suggestions | 6(1)(a) + 9(2)(a) | S → P (LLM) | Not stored by Spotr after the response. Provider retention per [#68](https://github.com/AvalancheTech/spotr/issues/68) terms (target: none, no training) | LLM provider (TBD) |
| 14 | AI chat consent record | Users | Server | Prove and enforce consent | 6(1)(c) | S | Life of account | — |
| 15 | Pseudonymous product metrics (timings, counts, outcome codes) | Users | App | MVP acceptance measures ([#72](https://github.com/AvalancheTech/spotr/issues/72)) | 6(1)(f), opt-out | S/P (TBD) | ≤12 months after the [#81](https://github.com/AvalancheTech/spotr/issues/81) go/no-go | — |
| 16 | Server/app logs, crash reports | Users | Infra | Security, debugging | 6(1)(f) | S, P (crash reporting TBD) | ≤30 days | Crash-reporting processor (TBD) |
| 17 | Pilot records: enrolment, eligibility, survey rating, free-text feedback | Testers | Tester | Run and evaluate the pilot | 6(1)(f) (tester agreement) | Team workspace | ≤12 months after the [#81](https://github.com/AvalancheTech/spotr/issues/81) decision | — |
| 18 | Backups of S | All above on the server | Infra | Disaster recovery | 6(1)(f) | P (hosting) | ≤35 days rolling ([#75](https://github.com/AvalancheTech/spotr/issues/75)) | Hosting provider |

## Must never happen

These are absolute rules. Each needs a test in the owning issue.

- No whole-workout or ambient audio archive, on the device or the server.
- No audio, transcript, confidence token or object key in workout events, generic preference
  JSON, application logs, crash reports, analytics or share-recipient responses.
- No audio or metadata persisted on the device unless the server has confirmed an active
  consent at that level. If unknown, process in memory and discard ([data model](../data-model.md)).
- STT contribution consent never authorises sending data to an LLM, and the reverse is
  equally true.
- No advertising SDKs, no data sale, and no health/fitness data used for marketing.
  This is also required by Apple guideline 5.1.3.
- No public links or public profiles. Hevy defaults profiles to public; Spotr does not.
- Opening a workout on another device never activates that device's microphone remotely.

## Processors (to be chosen and recorded here)

| Role | Candidate | Owner issue | Required before |
| --- | --- | --- | --- |
| Auth | TBD | [#39](https://github.com/AvalancheTech/spotr/issues/39) | Team pilot |
| Hosting, Postgres, object storage, backups | TBD (UK/EEA region preferred) | [#74](https://github.com/AvalancheTech/spotr/issues/74) | External beta |
| Speech recognition | On-device preferred; cloud only with notice update | [#24](https://github.com/AvalancheTech/spotr/issues/24) | Team pilot |
| LLM (history chat) | TBD; must offer no training on inputs and minimal retention | [#68](https://github.com/AvalancheTech/spotr/issues/68) | Chat enabled |
| Crash reporting / metrics | TBD; must allow payload scrubbing | [#72](https://github.com/AvalancheTech/spotr/issues/72) | External beta |

Each processor needs a UK GDPR Art. 28 contract (DPA). Each one outside the UK needs a
transfer mechanism (UK adequacy regulations, the IDTA or the UK Addendum to SCCs, or the
UK-US data bridge for certified US recipients). Record this in the table before the
processor receives tester data.

## Competitor baseline (reviewed 17 Nov 2026)

| Topic | Hevy (Hevy Studios S.L., Spain) | Strong (Strong Fitness PTE Ltd, Singapore) | Spotr MVP decision |
| --- | --- | --- | --- |
| Health-data classification | Heart rate and injuries are health data; explicit consent for each purpose | Nothing labelled health data; no lawful bases stated | Hevy-style split; no physiological fields in the MVP |
| Minimum age | 16+ | 13+ | 16+ |
| Profile/sharing default | Public by default | No sharing described | Private; read-only to selected users |
| AI | Optional, off by default; heart rate needs separate consent | None | Optional, off by default; explicit consent; notes excluded by default |
| Retention | While the account is open; body data deleted within 30 days of a request | "Indefinitely" until deleted | Until deletion; erasure within 30 days; voice limits 90 days / 12 months |
| Deletion | Via privacy email; partial deletion supported | In-app "Delete Strong Account" | In-app account deletion (Apple 5.1.1(v)) + per-stream deletion + STT withdrawal |
| Voice capture | None | None | Continuous listening during a workout; see the [DPIA](dpia.md) |

Neither competitor processes voice, so the EDPB Virtual Voice Assistant guidelines set the
standard for listening, not those apps.

## Sources

- ICO, [What information do IoT products use?](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/online-tracking/guidance-for-consumer-internet-of-things-products-and-services/what-information-do-iot-products-use) (health data from fitness data, inference)
- ICO, [Valid consent](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/consent/what-is-valid-consent/)
- EDPB, [Guidelines 02/2021 on virtual voice assistants v2.0](https://www.edpb.europa.eu/system/files/2021-07/edpb_guidelines_202102_on_vva_v2.0_adopted_en.pdf)
- Hevy, [privacy policy effective 30 Nov 2026](https://www.hevyapp.com/legal/privacy-policy-10-2026/)
- Strong, [privacy policy](https://help.strongapp.io/article/232-privacy-policy)
- Google Play, [Health apps declaration](https://support.google.com/googleplay/android-developer/answer/14738291) and [Health Connect publishing](https://developer.android.com/health-and-fitness/health-connect/publish)
- Apple, [App privacy details](https://developer.apple.com/support/app-privacy-on-the-app-store) and App Review Guidelines 5.1.1 / 5.1.3. Check the live text before submission.
