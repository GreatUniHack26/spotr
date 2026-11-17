# Spotr native MVP delivery plan

Deliver React Native on **iOS and Android**: start a workout and listen automatically, including with screen locked/app backgrounded, with pause/resume and microphone release at workout end. Offline SQLite is the local authority, backed by authenticated Postgres replication and FastAPI. No per-command tap is required.

## Scheduling and five-person split

The [MVP acceptance contract](product/mvp-acceptance.md) and
[pilot protocol](testing/pilot-protocol.md) record the 17 November 2026 product
decisions for #2: English, workouts up to two hours, the latest two stable OS majors
per platform at beta launch, and offline voice/manual workout features. Keep read-only
sharing and advanced workout commands. Limit the coach to history chat and general
training suggestions, without edits, medical/nutrition advice or a full training-plan
system. Speech-improvement exports are deferred; existing consent/deletion duties
remain. These decisions supersede the original broader scope below. Protocol sample
sizes are adjustable planning baselines. Implementation and release issues remain
open until their own evidence is accepted.

Seven milestone phases run in order. A phase exits only when its tasks meet acceptance, except a documented not-applicable cloud clause. Work inside a phase follows native blocker links. Epics organize workstreams, not additional gates. Phase numbers give order, not dates or week estimates.

Lanes A–E are **proposed ownership slots**, not GitHub usernames or skill assumptions. Pick one primary per lane; a neighbouring lane reviews the PR. Relative weights 2/3/5 are initial complexity/risk estimates, not time estimates. Rebalance after spikes and pair when a dependency prevents parallel progress. Claim issues before implementation; no people have been assigned automatically.

| Lane | Estimated units | Main tasks |
| --- | --- | --- |
| A | 47 | [#2](https://github.com/AvalancheTech/spotr/issues/2), [#19](https://github.com/AvalancheTech/spotr/issues/19), [#26](https://github.com/AvalancheTech/spotr/issues/26), [#28](https://github.com/AvalancheTech/spotr/issues/28), [#33](https://github.com/AvalancheTech/spotr/issues/33), [#40](https://github.com/AvalancheTech/spotr/issues/40), [#42](https://github.com/AvalancheTech/spotr/issues/42), [#43](https://github.com/AvalancheTech/spotr/issues/43), [#51](https://github.com/AvalancheTech/spotr/issues/51), [#58](https://github.com/AvalancheTech/spotr/issues/58), [#59](https://github.com/AvalancheTech/spotr/issues/59), [#67](https://github.com/AvalancheTech/spotr/issues/67), [#77](https://github.com/AvalancheTech/spotr/issues/77), [#79](https://github.com/AvalancheTech/spotr/issues/79) |
| B | 48 | [#18](https://github.com/AvalancheTech/spotr/issues/18), [#24](https://github.com/AvalancheTech/spotr/issues/24), [#25](https://github.com/AvalancheTech/spotr/issues/25), [#30](https://github.com/AvalancheTech/spotr/issues/30), [#38](https://github.com/AvalancheTech/spotr/issues/38), [#41](https://github.com/AvalancheTech/spotr/issues/41), [#46](https://github.com/AvalancheTech/spotr/issues/46), [#52](https://github.com/AvalancheTech/spotr/issues/52), [#55](https://github.com/AvalancheTech/spotr/issues/55), [#60](https://github.com/AvalancheTech/spotr/issues/60), [#65](https://github.com/AvalancheTech/spotr/issues/65), [#70](https://github.com/AvalancheTech/spotr/issues/70), [#78](https://github.com/AvalancheTech/spotr/issues/78), [#81](https://github.com/AvalancheTech/spotr/issues/81) |
| C | 46 | [#17](https://github.com/AvalancheTech/spotr/issues/17), [#21](https://github.com/AvalancheTech/spotr/issues/21), [#29](https://github.com/AvalancheTech/spotr/issues/29), [#31](https://github.com/AvalancheTech/spotr/issues/31), [#37](https://github.com/AvalancheTech/spotr/issues/37), [#39](https://github.com/AvalancheTech/spotr/issues/39), [#47](https://github.com/AvalancheTech/spotr/issues/47), [#49](https://github.com/AvalancheTech/spotr/issues/49), [#56](https://github.com/AvalancheTech/spotr/issues/56), [#63](https://github.com/AvalancheTech/spotr/issues/63), [#68](https://github.com/AvalancheTech/spotr/issues/68), [#69](https://github.com/AvalancheTech/spotr/issues/69), [#76](https://github.com/AvalancheTech/spotr/issues/76) |
| D | 47 | [#4](https://github.com/AvalancheTech/spotr/issues/4), [#20](https://github.com/AvalancheTech/spotr/issues/20), [#22](https://github.com/AvalancheTech/spotr/issues/22), [#35](https://github.com/AvalancheTech/spotr/issues/35), [#36](https://github.com/AvalancheTech/spotr/issues/36), [#44](https://github.com/AvalancheTech/spotr/issues/44), [#48](https://github.com/AvalancheTech/spotr/issues/48), [#53](https://github.com/AvalancheTech/spotr/issues/53), [#57](https://github.com/AvalancheTech/spotr/issues/57), [#61](https://github.com/AvalancheTech/spotr/issues/61), [#64](https://github.com/AvalancheTech/spotr/issues/64), [#71](https://github.com/AvalancheTech/spotr/issues/71), [#73](https://github.com/AvalancheTech/spotr/issues/73), [#75](https://github.com/AvalancheTech/spotr/issues/75) |
| E | 48 | [#3](https://github.com/AvalancheTech/spotr/issues/3), [#23](https://github.com/AvalancheTech/spotr/issues/23), [#27](https://github.com/AvalancheTech/spotr/issues/27), [#32](https://github.com/AvalancheTech/spotr/issues/32), [#34](https://github.com/AvalancheTech/spotr/issues/34), [#45](https://github.com/AvalancheTech/spotr/issues/45), [#50](https://github.com/AvalancheTech/spotr/issues/50), [#54](https://github.com/AvalancheTech/spotr/issues/54), [#62](https://github.com/AvalancheTech/spotr/issues/62), [#66](https://github.com/AvalancheTech/spotr/issues/66), [#72](https://github.com/AvalancheTech/spotr/issues/72), [#74](https://github.com/AvalancheTech/spotr/issues/74), [#80](https://github.com/AvalancheTech/spotr/issues/80) |

## Phase 01: Foundations

Milestone: https://github.com/AvalancheTech/spotr/milestone/1

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 4 | [#2](https://github.com/AvalancheTech/spotr/issues/2) Define the MVP acceptance contract and pilot measures; [#19](https://github.com/AvalancheTech/spotr/issues/19) Inventory iOS/Android devices and native audio requirements |
| B | 3 | [#18](https://github.com/AvalancheTech/spotr/issues/18) Review and accept the initial database migrations and contracts |
| C | 2 | [#17](https://github.com/AvalancheTech/spotr/issues/17) Add continuous integration for contracts, models and applications |
| D | 3 | [#4](https://github.com/AvalancheTech/spotr/issues/4) Define privacy, consent and data-handling requirements |
| E | 3 | [#3](https://github.com/AvalancheTech/spotr/issues/3) Create the React Native/Python monorepo and native build setup |

**Exit gate:** Accepted schema, shared build/CI setup, success criteria, privacy requirements and physical-device matrix exist. Foundation lane owners agree exports, proposed paths and API conventions.

## Phase 02: Feasibility and contracts

The [#19 device inventory](mobile/device-matrix.md) uses the owner-approved cohort:
five iPhone 14+ phones, AirPods and WH-1000XM5 headphones. Android emulation comes
first; a Samsung phone is acquired later. #19 accepts planning and requirements,
while #20 and release gates retain physical audio/Bluetooth/endurance evidence.
No per-person exact-model/firmware register is a foundation prerequisite.

Milestone: https://github.com/AvalancheTech/spotr/milestone/2

**Entry:** accept Phase 01. Earlier preparatory work is allowed against agreed interfaces; do not mark downstream integration accepted before blockers.

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 6 | [#26](https://github.com/AvalancheTech/spotr/issues/26) Calibrate confidence thresholds and plausibility policy; [#28](https://github.com/AvalancheTech/spotr/issues/28) Implement Python dataclasses and API boundary models |
| B | 7 | [#24](https://github.com/AvalancheTech/spotr/issues/24) Run the STT bake-off and select the recognition path; [#25](https://github.com/AvalancheTech/spotr/issues/25) Specify command grammar and ambiguity handling |
| C | 8 | [#21](https://github.com/AvalancheTech/spotr/issues/21) Spike native SQLite, sync engine and auth together; [#29](https://github.com/AvalancheTech/spotr/issues/29) Implement measurement rules and built-in unit conversion |
| D | 7 | [#20](https://github.com/AvalancheTech/spotr/issues/20) Prove workout-long native background audio on iOS and Android; [#22](https://github.com/AvalancheTech/spotr/issues/22) Select and license the initial exercise catalogue |
| E | 6 | [#23](https://github.com/AvalancheTech/spotr/issues/23) Build a consented gym-audio benchmark corpus; [#27](https://github.com/AvalancheTech/spotr/issues/27) Implement shared TypeScript domain types and codecs |

**Exit gate:** Native background audio and data/auth/STT spikes have evidence; catalogue/grammar/confidence policy and TS/Python models/unit rules are agreed. Both target platforms remain required.

## Phase 03: Domain engine and platform base

Milestone: https://github.com/AvalancheTech/spotr/milestone/3

**Entry:** accept Phase 02. Earlier preparatory work is allowed against agreed interfaces; do not mark downstream integration accepted before blockers.

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 6 | [#33](https://github.com/AvalancheTech/spotr/issues/33) Compile user actions into atomic event commands; [#40](https://github.com/AvalancheTech/spotr/issues/40) Build the React Native app shell and offline navigation |
| B | 6 | [#30](https://github.com/AvalancheTech/spotr/issues/30) Validate complete commands and domain references; [#38](https://github.com/AvalancheTech/spotr/issues/38) Apply server migrations and least-privilege database roles |
| C | 8 | [#31](https://github.com/AvalancheTech/spotr/issues/31) Implement server validation parity; [#37](https://github.com/AvalancheTech/spotr/issues/37) Build the FastAPI application and service configuration; [#39](https://github.com/AvalancheTech/spotr/issues/39) Implement sign-in, identity mapping and device sessions |
| D | 6 | [#35](https://github.com/AvalancheTech/spotr/issues/35) Bootstrap durable SQLite and local migration handling; [#36](https://github.com/AvalancheTech/spotr/issues/36) Import and cache catalogue, aliases and custom measurements |
| E | 7 | [#32](https://github.com/AvalancheTech/spotr/issues/32) Implement deterministic replay, undo and conflict projections; [#34](https://github.com/AvalancheTech/spotr/issues/34) Define the WorkoutStore repository interface |

**Exit gate:** Validated domain command/replay engine, store interfaces, SQLite migration layer, auth/database roles and native app shell are usable through tested interfaces.

## Phase 04: Offline sync and speech integration

Milestone: https://github.com/AvalancheTech/spotr/milestone/4

**Entry:** accept Phase 03. Earlier preparatory work is allowed against agreed interfaces; do not mark downstream integration accepted before blockers.

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 11 | [#42](https://github.com/AvalancheTech/spotr/issues/42) Implement authenticated event ingest or engine write adapter; [#43](https://github.com/AvalancheTech/spotr/issues/43) Implement account bootstrap and reference-data sync; [#51](https://github.com/AvalancheTech/spotr/issues/51) Implement on-device feedback and earbuds behaviour |
| B | 11 | [#41](https://github.com/AvalancheTech/spotr/issues/41) Implement the local WorkoutStore and projection queries; [#46](https://github.com/AvalancheTech/spotr/issues/46) Implement workout rules and personal-record detection; [#52](https://github.com/AvalancheTech/spotr/issues/52) Add rest, weight-adjustment and superset voice commands |
| C | 8 | [#47](https://github.com/AvalancheTech/spotr/issues/47) Implement native continuous capture and speech segmentation; [#49](https://github.com/AvalancheTech/spotr/issues/49) Implement the deterministic core command parser |
| D | 11 | [#44](https://github.com/AvalancheTech/spotr/issues/44) Implement event replication and client sync state; [#48](https://github.com/AvalancheTech/spotr/issues/48) Implement native recognition adapters and normalized speech results; [#53](https://github.com/AvalancheTech/spotr/issues/53) Build sign-in, account switching and unit settings |
| E | 8 | [#45](https://github.com/AvalancheTech/spotr/issues/45) Verify real offline and multi-device convergence; [#50](https://github.com/AvalancheTech/spotr/issues/50) Implement confidence, plausibility and confirmation state |

**Exit gate:** Real offline multi-device convergence passes; reference bootstrap, recognizer/parser/confirmation/feedback/segment pipeline and account settings are integrated. Native lifecycle/UI binding follows in Phase 5.

## Phase 05: Complete workout experience

Milestone: https://github.com/AvalancheTech/spotr/milestone/5

**Entry:** accept Phase 04. Earlier preparatory work is allowed against agreed interfaces; do not mark downstream integration accepted before blockers.

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 13 | [#58](https://github.com/AvalancheTech/spotr/issues/58) Implement the native workout listening lifecycle; [#59](https://github.com/AvalancheTech/spotr/issues/59) Integrate automatic workout listening, confirmation and review; [#67](https://github.com/AvalancheTech/spotr/issues/67) Prepare reviewed STT examples (exports deferred) |
| B | 14 | [#55](https://github.com/AvalancheTech/spotr/issues/55) Build history, corrections, undo/restore and conflict review; [#60](https://github.com/AvalancheTech/spotr/issues/60) Build native rest timers and background alerts; [#65](https://github.com/AvalancheTech/spotr/issues/65) Implement retention, withdrawal and object-deletion workers; [#70](https://github.com/AvalancheTech/spotr/issues/70) Evaluate coach responses and safety boundaries |
| C | 15 | [#56](https://github.com/AvalancheTech/spotr/issues/56) Build routines, supersets and workout-from-template; [#63](https://github.com/AvalancheTech/spotr/issues/63) Implement contribution consent API and settings UI; [#68](https://github.com/AvalancheTech/spotr/issues/68) Define AI coach scope, provider interface and data terms; [#69](https://github.com/AvalancheTech/spotr/issues/69) Implement coach context and authenticated API |
| D | 14 | [#57](https://github.com/AvalancheTech/spotr/issues/57) Build custom exercise, alias and measurement settings; [#61](https://github.com/AvalancheTech/spotr/issues/61) Implement owner-controlled read-only share APIs; [#64](https://github.com/AvalancheTech/spotr/issues/64) Implement private audio/metadata capture and upload; [#71](https://github.com/AvalancheTech/spotr/issues/71) Build the coach UI and processing choice |
| E | 16 | [#54](https://github.com/AvalancheTech/spotr/issues/54) Build manual current-workout and strength/cardio logging; [#62](https://github.com/AvalancheTech/spotr/issues/62) Build sharing controls and online shared views; [#66](https://github.com/AvalancheTech/spotr/issues/66) Implement account erasure and device/cache revocation; [#72](https://github.com/AvalancheTech/spotr/issues/72) Instrument privacy-preserving MVP metrics |

**Exit gate:** All agreed workout/routine/customization/sharing/coach/contribution features are implemented, with workout-triggered native background listening and reliable cleanup. Integration and privacy release gates remain open for Phase 6.

## Phase 06: Release validation

Milestone: https://github.com/AvalancheTech/spotr/milestone/6

**Entry:** accept Phase 05. Earlier preparatory work is allowed against agreed interfaces; do not mark downstream integration accepted before blockers.

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 5 | [#77](https://github.com/AvalancheTech/spotr/issues/77) Run full product and authorization integration tests |
| B | 5 | [#78](https://github.com/AvalancheTech/spotr/issues/78) Verify real-phone usability, accessibility and performance |
| C | 5 | [#76](https://github.com/AvalancheTech/spotr/issues/76) Soak-test continuous listening and accidental-command prevention |
| D | 6 | [#73](https://github.com/AvalancheTech/spotr/issues/73) Verify consent and voice-data lifecycle end to end; [#75](https://github.com/AvalancheTech/spotr/issues/75) Verify backups, restore, app upgrades and recovery |
| E | 5 | [#74](https://github.com/AvalancheTech/spotr/issues/74) Deploy the tester backend and distribute signed native builds |

**Exit gate:** Signed tester builds, deployed environment, full-product/privacy/security/device/soak/recovery checks meet thresholds. Block release on silent audio gaps, false writes, data loss/leaks or failed erasure.

## Phase 07: Gym pilot and MVP acceptance

Milestone: https://github.com/AvalancheTech/spotr/milestone/7

**Entry:** accept Phase 06. Earlier preparatory work is allowed against agreed interfaces; do not mark downstream integration accepted before blockers.

| Lane | Units | Dependency-ordered tasks |
| --- | --- | --- |
| A | 2 | [#79](https://github.com/AvalancheTech/spotr/issues/79) Prepare pilot recruitment, onboarding and readiness review |
| B | 2 | [#81](https://github.com/AvalancheTech/spotr/issues/81) Triage pilot findings and accept the MVP |
| C | 0 | Pair on pilot support, evidence review, defect fixes and release acceptance; no independent feature task in this phase. |
| D | 0 | Pair on pilot support, evidence review, defect fixes and release acceptance; no independent feature task in this phase. |
| E | 3 | [#80](https://github.com/AvalancheTech/spotr/issues/80) Run the gym pilot and collect reviewed outcomes |

**Exit gate:** Pilot meets success criteria; release blockers have follow-up issues and verified fixes; explicit go/no-go and operational handoff recorded.

## Parent workstreams

- [#1](https://github.com/AvalancheTech/spotr/issues/1) — Foundations and product decisions
- [#6](https://github.com/AvalancheTech/spotr/issues/6) — Resolve platform and voice unknowns
- [#7](https://github.com/AvalancheTech/spotr/issues/7) — Domain models and event behaviour
- [#8](https://github.com/AvalancheTech/spotr/issues/8) — Local storage and offline catalogue
- [#9](https://github.com/AvalancheTech/spotr/issues/9) — Backend, identity and sync
- [#10](https://github.com/AvalancheTech/spotr/issues/10) — Voice command pipeline
- [#11](https://github.com/AvalancheTech/spotr/issues/11) — React Native workout experience
- [#12](https://github.com/AvalancheTech/spotr/issues/12) — Read-only sharing
- [#13](https://github.com/AvalancheTech/spotr/issues/13) — Consent and STT contributions
- [#14](https://github.com/AvalancheTech/spotr/issues/14) — AI workout coach
- [#15](https://github.com/AvalancheTech/spotr/issues/15) — Operations and release verification
- [#16](https://github.com/AvalancheTech/spotr/issues/16) — Gym pilot and MVP acceptance

## Canonical references and integration ownership

[Repository README: schema, contracts and setup](https://github.com/AvalancheTech/spotr/blob/main/README.md) · [Data model](https://github.com/AvalancheTech/spotr/blob/main/docs/data-model.md)

All proposed paths live under `apps/mobile` (React Native/native audio), `packages/domain` (shared models/parser/handlers/replay/store interfaces), `services/api` (FastAPI/domain/auth/services/jobs), `database` (reviewed migrations/contracts), `tests`/`tools` (cross-language/E2E/evals), `infrastructure` (deployment/jobs), and `docs`. The foundation issue finalizes package commands and exports. Coordinate shared-file changes in the owning issue before implementation.

Schema artifacts are published in the repo/README, not reference issues. The [schema v1 acceptance review](testing/schema-v1-acceptance.md) records #18's amendments, checks and accepted limits. Do not duplicate a sync-engine write API, weaken server validation, or let UI/native code bypass shared handlers/store. Full event replay/undo and consent rules are linked in each subtask.

## MVP scope and exclusions

Strength and cardio; optional/custom measurements; combined dumbbell weight; routines/supersets; correction/undo/restore; all specified voice commands; read-only selected-user sharing; history chat and general training suggestions; opt-in STT metadata/raw clips and expiry/erasure. Speech-improvement exports are deferred by the #2 product decision; #67 retains reviewed-example work only. Existing task dependencies continue to apply to that remaining work. No full training-plan system, medical/nutrition advice, web/PWA delivery, human coach/team accounts, wearables, billing or model-training platform.
