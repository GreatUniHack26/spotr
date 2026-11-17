# Spotr MVP issue drafts

The [MVP acceptance contract](product/mvp-acceptance.md) and
[pilot protocol](testing/pilot-protocol.md) supersede the original scope assumptions
here: keep read-only sharing; limit the coach to history chat and general training
suggestions; defer speech-improvement exports. Numerical targets are flexible initial
baselines and may evolve with requirements and recorded test evidence. Historical
issue drafts below must be read with these scope decisions; live issues carry the
updated implementation boundaries.

Planning baseline · published 2026-11-17. **Use the [GitHub roadmap](https://github.com/AvalancheTech/spotr/issues/5) for phase milestones, current blockers, ownership lanes and expanded implementation details.**

This backlog contains **12 parent tasks and 68 subtasks**. The MVP is a **React Native app for iOS and Android with continuous workout-scoped listening, including screen lock and background operation**. This user-confirmed direction supersedes the PWA/push-to-talk assumptions in the supplied plan. Stable local IDs are not GitHub issue numbers.

## Confirmed MVP experience

1. The user starts a workout in the app. After microphone/recognition permission, listening starts automatically.
2. The user speaks workout commands without holding a button or tapping for each utterance. Listening continues while the screen is locked or another app is in front.
3. The user can pause/resume listening with clear state and supported native controls. The app reports interruption or failure honestly.
4. Ending/abandoning the workout, signing out or explicitly stopping releases the microphone and rejects pending/stale recognition results. A process kill or reboot is not a promise of uninterrupted listening or automatic restart.
5. Continuous listening processes bounded audio in memory. Storing metadata or command clips for STT improvement requires the separate optional consent levels; it never implies archiving a whole workout’s ambient audio.

## Scope for review

- React Native on **iOS and Android**, shared TypeScript, FastAPI, native SQLite and Postgres replication, sign-in from first use and multi-device offline edits. Native development/release builds are required for audio/background validation.
- Strength and cardio, custom exercises/measurements, combined external weight, units, targets/actuals, routines, supersets/circuits, history, review, corrections, reversible undo and read-only sharing.
- Core voice commands first; rest timers, add-weight and superset commands follow within this full-scope MVP draft. There is no per-command push-to-talk requirement or mandatory wake phrase in the confirmed flow; false-trigger safeguards must be tested.
- The AI workout coach remains included from the original plan. Human coach/team accounts remain excluded; AI-coach scope is still reviewable in MVP-001.
- Optional STT improvement contributions: metadata or raw plus metadata, off by default; 90-day audio and 12-month metadata ceilings, deletion and a restricted reviewed dataset export. Model training/fine-tuning is outside this MVP.
- Cloud fallback is conditional on the bake-off and processing/privacy review. On-device-first continuous capture does not authorize full-session cloud streaming.
- PWA/web delivery, wearables, public sharing, collaborative editing, human coach accounts, teams, billing and a model-training platform are outside this MVP.

## Dependency order and stable IDs

The **Order** column and detailed subtasks form a validated topological sequence: each blocker appears earlier. IDs remain stable from the first draft, so newly added MVP-065–068 appear at their dependency position rather than at the end. Independent tasks can proceed together when their own blockers are accepted. Parent tasks are organizational rollups, not extra blockers.

Only MVP-004 is already implemented locally and awaiting review. All other entries are issue drafts, not completed app features. Numerical budgets, exact native framework/modules, minimum OS versions and providers are selected by the relevant decision/spike issues. **Background listening on both platforms is a required acceptance gate, not an optional enhancement.**

## Parent tasks and hierarchy

| Parent | Outcome | Subtasks |
| --- | --- | --- |
| [EP01: Foundations and product decisions](#ep01) | Establish the build, reviewed schema and measurable MVP scope. | [MVP-001](#mvp-001), [MVP-002](#mvp-002), [MVP-003](#mvp-003), [MVP-004](#mvp-004), [MVP-005](#mvp-005) |
| [EP02: Resolve platform and voice unknowns](#ep02) | Select viable sync/auth and STT approaches using device evidence. | [MVP-006](#mvp-006), [MVP-065](#mvp-065), [MVP-007](#mvp-007), [MVP-008](#mvp-008), [MVP-009](#mvp-009), [MVP-010](#mvp-010), [MVP-011](#mvp-011), [MVP-012](#mvp-012) |
| [EP03: Domain models and event behaviour](#ep03) | Make the schema executable through shared models, validation and deterministic replay. | [MVP-013](#mvp-013), [MVP-014](#mvp-014), [MVP-015](#mvp-015), [MVP-016](#mvp-016), [MVP-017](#mvp-017), [MVP-018](#mvp-018), [MVP-019](#mvp-019), [MVP-020](#mvp-020) |
| [EP04: Local storage and offline catalogue](#ep04) | Persist usable workouts safely on the React Native app. | [MVP-021](#mvp-021), [MVP-022](#mvp-022), [MVP-023](#mvp-023) |
| [EP05: Backend, identity and sync](#ep05) | Connect authenticated local-first clients to isolated server data. | [MVP-024](#mvp-024), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-027](#mvp-027), [MVP-028](#mvp-028), [MVP-029](#mvp-029), [MVP-030](#mvp-030), [MVP-031](#mvp-031) |
| [EP06: Voice command pipeline](#ep06) | Convert speech into validated commands with calibrated confidence and feedback. | [MVP-066](#mvp-066), [MVP-032](#mvp-032), [MVP-033](#mvp-033), [MVP-034](#mvp-034), [MVP-035](#mvp-035), [MVP-036](#mvp-036), [MVP-067](#mvp-067) |
| [EP07: React Native workout experience](#ep07) | Deliver strength/cardio logging, history, routines and customization on phones. | [MVP-037](#mvp-037), [MVP-038](#mvp-038), [MVP-039](#mvp-039), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-042](#mvp-042), [MVP-043](#mvp-043), [MVP-044](#mvp-044) |
| [EP08: Read-only sharing](#ep08) | Let owners share workouts/routines with selected existing users. | [MVP-045](#mvp-045), [MVP-046](#mvp-046) |
| [EP09: Consent and STT contributions](#ep09) | Collect optional metadata/audio and enforce retention, withdrawal and erasure. | [MVP-047](#mvp-047), [MVP-048](#mvp-048), [MVP-049](#mvp-049), [MVP-050](#mvp-050), [MVP-051](#mvp-051), [MVP-052](#mvp-052) |
| [EP10: AI workout coach](#ep10) | Deliver the bounded AI coach included in the original plan, without human coach accounts. | [MVP-053](#mvp-053), [MVP-054](#mvp-054), [MVP-055](#mvp-055), [MVP-056](#mvp-056) |
| [EP11: Operations and release verification](#ep11) | Deploy a recoverable tester environment and verify the complete product. | [MVP-057](#mvp-057), [MVP-058](#mvp-058), [MVP-059](#mvp-059), [MVP-068](#mvp-068), [MVP-060](#mvp-060), [MVP-061](#mvp-061) |
| [EP12: Gym pilot and MVP acceptance](#ep12) | Run the agreed pilot and decide against measured release criteria. | [MVP-062](#mvp-062), [MVP-063](#mvp-063), [MVP-064](#mvp-064) |

## Dependency-ordered execution list

| Order | Local issue | Parent | Title | Blocked by | State |
| --- | --- | --- | --- | --- | --- |
| 1 | [MVP-001](#mvp-001) | [EP01](#ep01) | Define the MVP acceptance contract and pilot measures | None | Draft |
| 2 | [MVP-002](#mvp-002) | [EP01](#ep01) | Create the React Native/Python monorepo and native build setup | None | Draft |
| 3 | [MVP-003](#mvp-003) | [EP01](#ep01) | Add continuous integration for contracts, models and applications | [MVP-002](#mvp-002) | Draft |
| 4 | [MVP-004](#mvp-004) | [EP01](#ep01) | Review and accept the initial database migrations and contracts | None | Implemented locally; awaiting review |
| 5 | [MVP-005](#mvp-005) | [EP01](#ep01) | Define privacy, consent and data-handling requirements | [MVP-001](#mvp-001) | Draft |
| 6 | [MVP-006](#mvp-006) | [EP02](#ep02) | Inventory iOS/Android devices and native audio requirements | [MVP-001](#mvp-001) | Draft |
| 7 | [MVP-065](#mvp-065) | [EP02](#ep02) | Prove workout-long native background audio on iOS and Android | [MVP-002](#mvp-002), [MVP-005](#mvp-005), [MVP-006](#mvp-006) | Draft |
| 8 | [MVP-007](#mvp-007) | [EP02](#ep02) | Spike native SQLite, sync engine and auth together | [MVP-002](#mvp-002), [MVP-004](#mvp-004), [MVP-006](#mvp-006) | Draft |
| 9 | [MVP-008](#mvp-008) | [EP02](#ep02) | Select and license the initial exercise catalogue | [MVP-004](#mvp-004), [MVP-005](#mvp-005) | Draft |
| 10 | [MVP-009](#mvp-009) | [EP02](#ep02) | Build a consented gym-audio benchmark corpus | [MVP-005](#mvp-005), [MVP-006](#mvp-006), [MVP-008](#mvp-008) | Draft |
| 11 | [MVP-010](#mvp-010) | [EP02](#ep02) | Run the STT bake-off and select the recognition path | [MVP-002](#mvp-002), [MVP-065](#mvp-065), [MVP-009](#mvp-009) | Draft |
| 12 | [MVP-011](#mvp-011) | [EP02](#ep02) | Specify command grammar and ambiguity handling | [MVP-001](#mvp-001), [MVP-008](#mvp-008) | Draft |
| 13 | [MVP-012](#mvp-012) | [EP02](#ep02) | Calibrate confidence thresholds and plausibility policy | [MVP-001](#mvp-001), [MVP-010](#mvp-010), [MVP-011](#mvp-011) | Draft |
| 14 | [MVP-013](#mvp-013) | [EP03](#ep03) | Implement shared TypeScript domain types and codecs | [MVP-002](#mvp-002), [MVP-004](#mvp-004) | Draft |
| 15 | [MVP-014](#mvp-014) | [EP03](#ep03) | Implement Python dataclasses and API boundary models | [MVP-002](#mvp-002), [MVP-004](#mvp-004) | Draft |
| 16 | [MVP-015](#mvp-015) | [EP03](#ep03) | Implement measurement rules and built-in unit conversion | [MVP-013](#mvp-013) | Draft |
| 17 | [MVP-016](#mvp-016) | [EP03](#ep03) | Validate complete commands and domain references | [MVP-011](#mvp-011), [MVP-013](#mvp-013), [MVP-015](#mvp-015) | Draft |
| 18 | [MVP-017](#mvp-017) | [EP03](#ep03) | Implement server validation parity | [MVP-014](#mvp-014), [MVP-016](#mvp-016) | Draft |
| 19 | [MVP-018](#mvp-018) | [EP03](#ep03) | Implement deterministic replay, undo and conflict projections | [MVP-013](#mvp-013), [MVP-016](#mvp-016) | Draft |
| 20 | [MVP-019](#mvp-019) | [EP03](#ep03) | Compile user actions into atomic event commands | [MVP-011](#mvp-011), [MVP-015](#mvp-015), [MVP-016](#mvp-016), [MVP-018](#mvp-018) | Draft |
| 21 | [MVP-020](#mvp-020) | [EP03](#ep03) | Define the WorkoutStore repository interface | [MVP-013](#mvp-013), [MVP-018](#mvp-018), [MVP-019](#mvp-019) | Draft |
| 22 | [MVP-021](#mvp-021) | [EP04](#ep04) | Bootstrap durable SQLite and local migration handling | [MVP-002](#mvp-002), [MVP-004](#mvp-004), [MVP-007](#mvp-007) | Draft |
| 23 | [MVP-022](#mvp-022) | [EP04](#ep04) | Implement the local WorkoutStore and projection queries | [MVP-018](#mvp-018), [MVP-019](#mvp-019), [MVP-020](#mvp-020), [MVP-021](#mvp-021) | Draft |
| 24 | [MVP-023](#mvp-023) | [EP04](#ep04) | Import and cache catalogue, aliases and custom measurements | [MVP-008](#mvp-008), [MVP-015](#mvp-015), [MVP-021](#mvp-021) | Draft |
| 25 | [MVP-024](#mvp-024) | [EP05](#ep05) | Build the FastAPI application and service configuration | [MVP-002](#mvp-002), [MVP-007](#mvp-007), [MVP-014](#mvp-014) | Draft |
| 26 | [MVP-025](#mvp-025) | [EP05](#ep05) | Apply server migrations and least-privilege database roles | [MVP-003](#mvp-003), [MVP-004](#mvp-004), [MVP-007](#mvp-007), [MVP-024](#mvp-024) | Draft |
| 27 | [MVP-026](#mvp-026) | [EP05](#ep05) | Implement sign-in, identity mapping and device sessions | [MVP-005](#mvp-005), [MVP-007](#mvp-007), [MVP-025](#mvp-025) | Draft |
| 28 | [MVP-027](#mvp-027) | [EP05](#ep05) | Implement authenticated event ingest or engine write adapter | [MVP-017](#mvp-017), [MVP-025](#mvp-025), [MVP-026](#mvp-026) | Draft |
| 29 | [MVP-028](#mvp-028) | [EP05](#ep05) | Implement account bootstrap and reference-data sync | [MVP-023](#mvp-023), [MVP-026](#mvp-026) | Draft |
| 30 | [MVP-029](#mvp-029) | [EP05](#ep05) | Implement event replication and client sync state | [MVP-007](#mvp-007), [MVP-022](#mvp-022), [MVP-027](#mvp-027), [MVP-028](#mvp-028) | Draft |
| 31 | [MVP-030](#mvp-030) | [EP05](#ep05) | Verify real offline and multi-device convergence | [MVP-029](#mvp-029) | Draft |
| 32 | [MVP-031](#mvp-031) | [EP05](#ep05) | Implement workout rules and personal-record detection | [MVP-015](#mvp-015), [MVP-018](#mvp-018), [MVP-027](#mvp-027) | Draft |
| 33 | [MVP-066](#mvp-066) | [EP06](#ep06) | Implement native continuous capture and speech segmentation | [MVP-065](#mvp-065), [MVP-010](#mvp-010), [MVP-013](#mvp-013) | Draft |
| 34 | [MVP-032](#mvp-032) | [EP06](#ep06) | Implement native recognition adapters and normalized speech results | [MVP-065](#mvp-065), [MVP-010](#mvp-010), [MVP-013](#mvp-013) | Draft |
| 35 | [MVP-033](#mvp-033) | [EP06](#ep06) | Implement the deterministic core command parser | [MVP-011](#mvp-011), [MVP-013](#mvp-013), [MVP-015](#mvp-015), [MVP-023](#mvp-023) | Draft |
| 36 | [MVP-034](#mvp-034) | [EP06](#ep06) | Implement confidence, plausibility and confirmation state | [MVP-012](#mvp-012), [MVP-016](#mvp-016), [MVP-019](#mvp-019), [MVP-032](#mvp-032), [MVP-033](#mvp-033) | Draft |
| 37 | [MVP-035](#mvp-035) | [EP06](#ep06) | Implement on-device feedback and earbuds behaviour | [MVP-006](#mvp-006), [MVP-032](#mvp-032), [MVP-034](#mvp-034) | Draft |
| 38 | [MVP-036](#mvp-036) | [EP06](#ep06) | Add rest, weight-adjustment and superset voice commands | [MVP-019](#mvp-019), [MVP-033](#mvp-033), [MVP-034](#mvp-034) | Draft |
| 39 | [MVP-037](#mvp-037) | [EP07](#ep07) | Build the React Native app shell and offline navigation | [MVP-002](#mvp-002), [MVP-006](#mvp-006), [MVP-021](#mvp-021) | Draft |
| 40 | [MVP-038](#mvp-038) | [EP07](#ep07) | Build sign-in, account switching and unit settings | [MVP-026](#mvp-026), [MVP-028](#mvp-028), [MVP-037](#mvp-037) | Draft |
| 41 | [MVP-039](#mvp-039) | [EP07](#ep07) | Build manual current-workout and strength/cardio logging | [MVP-019](#mvp-019), [MVP-022](#mvp-022), [MVP-023](#mvp-023), [MVP-038](#mvp-038) | Draft |
| 42 | [MVP-040](#mvp-040) | [EP07](#ep07) | Build history, corrections, undo/restore and conflict review | [MVP-022](#mvp-022), [MVP-029](#mvp-029), [MVP-031](#mvp-031), [MVP-039](#mvp-039) | Draft |
| 43 | [MVP-041](#mvp-041) | [EP07](#ep07) | Build routines, supersets and workout-from-template | [MVP-019](#mvp-019), [MVP-022](#mvp-022), [MVP-023](#mvp-023), [MVP-039](#mvp-039) | Draft |
| 44 | [MVP-042](#mvp-042) | [EP07](#ep07) | Build custom exercise, alias and measurement settings | [MVP-023](#mvp-023), [MVP-028](#mvp-028), [MVP-039](#mvp-039) | Draft |
| 45 | [MVP-067](#mvp-067) | [EP06](#ep06) | Implement the native workout listening lifecycle | [MVP-019](#mvp-019), [MVP-066](#mvp-066), [MVP-032](#mvp-032), [MVP-037](#mvp-037) | Draft |
| 46 | [MVP-043](#mvp-043) | [EP07](#ep07) | Integrate automatic workout listening, confirmation and review | [MVP-034](#mvp-034), [MVP-035](#mvp-035), [MVP-036](#mvp-036), [MVP-039](#mvp-039), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-067](#mvp-067) | Draft |
| 47 | [MVP-044](#mvp-044) | [EP07](#ep07) | Build native rest timers and background alerts | [MVP-019](#mvp-019), [MVP-036](#mvp-036), [MVP-037](#mvp-037), [MVP-039](#mvp-039) | Draft |
| 48 | [MVP-045](#mvp-045) | [EP08](#ep08) | Implement owner-controlled read-only share APIs | [MVP-005](#mvp-005), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-027](#mvp-027) | Draft |
| 49 | [MVP-046](#mvp-046) | [EP08](#ep08) | Build sharing controls and online shared views | [MVP-037](#mvp-037), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-045](#mvp-045) | Draft |
| 50 | [MVP-047](#mvp-047) | [EP09](#ep09) | Implement contribution consent API and settings UI | [MVP-005](#mvp-005), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-037](#mvp-037), [MVP-038](#mvp-038) | Draft |
| 51 | [MVP-048](#mvp-048) | [EP09](#ep09) | Implement private audio/metadata capture and upload | [MVP-014](#mvp-014), [MVP-024](#mvp-024), [MVP-032](#mvp-032), [MVP-047](#mvp-047) | Draft |
| 52 | [MVP-049](#mvp-049) | [EP09](#ep09) | Implement retention, withdrawal and object-deletion workers | [MVP-025](#mvp-025), [MVP-047](#mvp-047), [MVP-048](#mvp-048) | Draft |
| 53 | [MVP-050](#mvp-050) | [EP09](#ep09) | Implement account erasure and device/cache revocation | [MVP-026](#mvp-026), [MVP-028](#mvp-028), [MVP-029](#mvp-029), [MVP-045](#mvp-045), [MVP-049](#mvp-049) | Draft |
| 54 | [MVP-051](#mvp-051) | [EP09](#ep09) | Prepare reviewed STT examples and consent-gated dataset exports | [MVP-005](#mvp-005), [MVP-048](#mvp-048), [MVP-049](#mvp-049) | Draft |
| 55 | [MVP-052](#mvp-052) | [EP09](#ep09) | Verify consent and voice-data lifecycle end to end | [MVP-043](#mvp-043), [MVP-047](#mvp-047), [MVP-048](#mvp-048), [MVP-049](#mvp-049), [MVP-050](#mvp-050), [MVP-051](#mvp-051) | Draft |
| 56 | [MVP-053](#mvp-053) | [EP10](#ep10) | Define AI coach scope, provider interface and data terms | [MVP-001](#mvp-001), [MVP-005](#mvp-005), [MVP-014](#mvp-014), [MVP-024](#mvp-024) | Draft |
| 57 | [MVP-054](#mvp-054) | [EP10](#ep10) | Implement coach context and authenticated API | [MVP-017](#mvp-017), [MVP-026](#mvp-026), [MVP-029](#mvp-029), [MVP-031](#mvp-031), [MVP-053](#mvp-053) | Draft |
| 58 | [MVP-055](#mvp-055) | [EP10](#ep10) | Evaluate coach responses and safety boundaries | [MVP-054](#mvp-054) | Draft |
| 59 | [MVP-056](#mvp-056) | [EP10](#ep10) | Build the coach UI and processing choice | [MVP-037](#mvp-037), [MVP-039](#mvp-039), [MVP-053](#mvp-053), [MVP-054](#mvp-054), [MVP-055](#mvp-055) | Draft |
| 60 | [MVP-057](#mvp-057) | [EP11](#ep11) | Instrument privacy-preserving MVP metrics | [MVP-001](#mvp-001), [MVP-005](#mvp-005), [MVP-024](#mvp-024), [MVP-034](#mvp-034), [MVP-039](#mvp-039) | Draft |
| 61 | [MVP-058](#mvp-058) | [EP11](#ep11) | Deploy the tester backend and distribute signed native builds | [MVP-003](#mvp-003), [MVP-007](#mvp-007), [MVP-024](#mvp-024), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-037](#mvp-037), [MVP-047](#mvp-047), [MVP-048](#mvp-048) | Draft |
| 62 | [MVP-059](#mvp-059) | [EP11](#ep11) | Verify backups, restore, app upgrades and recovery | [MVP-021](#mvp-021), [MVP-029](#mvp-029), [MVP-049](#mvp-049), [MVP-050](#mvp-050), [MVP-058](#mvp-058) | Draft |
| 63 | [MVP-068](#mvp-068) | [EP11](#ep11) | Soak-test continuous listening and accidental-command prevention | [MVP-035](#mvp-035), [MVP-043](#mvp-043), [MVP-058](#mvp-058) | Draft |
| 64 | [MVP-060](#mvp-060) | [EP11](#ep11) | Run full product and authorization integration tests | [MVP-030](#mvp-030), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-042](#mvp-042), [MVP-043](#mvp-043), [MVP-044](#mvp-044), [MVP-046](#mvp-046), [MVP-052](#mvp-052), [MVP-056](#mvp-056), [MVP-057](#mvp-057), [MVP-058](#mvp-058), [MVP-068](#mvp-068) | Draft |
| 65 | [MVP-061](#mvp-061) | [EP11](#ep11) | Verify real-phone usability, accessibility and performance | [MVP-006](#mvp-006), [MVP-035](#mvp-035), [MVP-043](#mvp-043), [MVP-044](#mvp-044), [MVP-046](#mvp-046), [MVP-056](#mvp-056), [MVP-058](#mvp-058), [MVP-060](#mvp-060) | Draft |
| 66 | [MVP-062](#mvp-062) | [EP12](#ep12) | Prepare pilot recruitment, onboarding and readiness review | [MVP-001](#mvp-001), [MVP-005](#mvp-005), [MVP-059](#mvp-059), [MVP-060](#mvp-060), [MVP-061](#mvp-061) | Draft |
| 67 | [MVP-063](#mvp-063) | [EP12](#ep12) | Run the gym pilot and collect reviewed outcomes | [MVP-057](#mvp-057), [MVP-062](#mvp-062) | Draft |
| 68 | [MVP-064](#mvp-064) | [EP12](#ep12) | Triage pilot findings and accept the MVP | [MVP-063](#mvp-063) | Draft |

## Work that can start immediately

The independent roots are [MVP-001](#mvp-001), [MVP-002](#mvp-002), [MVP-004](#mvp-004). Follow individual blockers rather than waiting for an entire parent task.

Native listening path: [MVP-006](#mvp-006) → [MVP-065](#mvp-065) → [MVP-010](#mvp-010) → [MVP-066](#mvp-066) → [MVP-067](#mvp-067) → [MVP-043](#mvp-043) → [MVP-068](#mvp-068). All additional listed blockers still apply.

Core storage path: [MVP-004](#mvp-004) → [MVP-007](#mvp-007) → [MVP-021](#mvp-021) → [MVP-022](#mvp-022) → [MVP-029](#mvp-029) → [MVP-030](#mvp-030).

## Detailed parent tasks

<a id="ep01"></a>

### EP01 — Foundations and product decisions

Establish the build, reviewed schema and measurable MVP scope.

**Children:** [MVP-001](#mvp-001), [MVP-002](#mvp-002), [MVP-003](#mvp-003), [MVP-004](#mvp-004), [MVP-005](#mvp-005).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep02"></a>

### EP02 — Resolve platform and voice unknowns

Select viable sync/auth and STT approaches using device evidence.

**Children:** [MVP-006](#mvp-006), [MVP-065](#mvp-065), [MVP-007](#mvp-007), [MVP-008](#mvp-008), [MVP-009](#mvp-009), [MVP-010](#mvp-010), [MVP-011](#mvp-011), [MVP-012](#mvp-012).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep03"></a>

### EP03 — Domain models and event behaviour

Make the schema executable through shared models, validation and deterministic replay.

**Children:** [MVP-013](#mvp-013), [MVP-014](#mvp-014), [MVP-015](#mvp-015), [MVP-016](#mvp-016), [MVP-017](#mvp-017), [MVP-018](#mvp-018), [MVP-019](#mvp-019), [MVP-020](#mvp-020).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep04"></a>

### EP04 — Local storage and offline catalogue

Persist usable workouts safely on the React Native app.

**Children:** [MVP-021](#mvp-021), [MVP-022](#mvp-022), [MVP-023](#mvp-023).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep05"></a>

### EP05 — Backend, identity and sync

Connect authenticated local-first clients to isolated server data.

**Children:** [MVP-024](#mvp-024), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-027](#mvp-027), [MVP-028](#mvp-028), [MVP-029](#mvp-029), [MVP-030](#mvp-030), [MVP-031](#mvp-031).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep06"></a>

### EP06 — Voice command pipeline

Convert speech into validated commands with calibrated confidence and feedback.

**Children:** [MVP-066](#mvp-066), [MVP-032](#mvp-032), [MVP-033](#mvp-033), [MVP-034](#mvp-034), [MVP-035](#mvp-035), [MVP-036](#mvp-036), [MVP-067](#mvp-067).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep07"></a>

### EP07 — React Native workout experience

Deliver strength/cardio logging, history, routines and customization on phones.

**Children:** [MVP-037](#mvp-037), [MVP-038](#mvp-038), [MVP-039](#mvp-039), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-042](#mvp-042), [MVP-043](#mvp-043), [MVP-044](#mvp-044).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep08"></a>

### EP08 — Read-only sharing

Let owners share workouts/routines with selected existing users.

**Children:** [MVP-045](#mvp-045), [MVP-046](#mvp-046).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep09"></a>

### EP09 — Consent and STT contributions

Collect optional metadata/audio and enforce retention, withdrawal and erasure.

**Children:** [MVP-047](#mvp-047), [MVP-048](#mvp-048), [MVP-049](#mvp-049), [MVP-050](#mvp-050), [MVP-051](#mvp-051), [MVP-052](#mvp-052).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep10"></a>

### EP10 — AI workout coach

Deliver the bounded AI coach included in the original plan, without human coach accounts.

**Children:** [MVP-053](#mvp-053), [MVP-054](#mvp-054), [MVP-055](#mvp-055), [MVP-056](#mvp-056).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep11"></a>

### EP11 — Operations and release verification

Deploy a recoverable tester environment and verify the complete product.

**Children:** [MVP-057](#mvp-057), [MVP-058](#mvp-058), [MVP-059](#mvp-059), [MVP-068](#mvp-068), [MVP-060](#mvp-060), [MVP-061](#mvp-061).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

<a id="ep12"></a>

### EP12 — Gym pilot and MVP acceptance

Run the agreed pilot and decide against measured release criteria.

**Children:** [MVP-062](#mvp-062), [MVP-063](#mvp-063), [MVP-064](#mvp-064).

**Acceptance:** All required children are accepted with linked evidence. Conditional cloud clauses may be recorded as not applicable; the confirmed native and background-listening requirements still apply.

## Detailed subtasks in dependency order

<a id="mvp-001"></a>

### MVP-001 — Define the MVP acceptance contract and pilot measures

**Order:** 1 · **Parent:** [EP01](#ep01) · **State:** Draft · **Blocked by:** None

Write the product acceptance contract before choosing numerical performance or accuracy targets.

**Acceptance criteria**

- [ ] Agree correct-log rate, false commands per listening hour, duplicate/missed-command rate, confirmation/logging latency, full-session battery/thermal budgets and their measurement methods.
- [ ] Confirm iOS and Android minimum OS/device coverage, pilot size/duration, supported language(s), expected workout length, and continuous listening while screen-locked/backgrounded.
- [ ] Review the remaining scope choices: AI coach, advanced voice commands, read-only sharing and contribution export. React Native and automatic workout-scoped listening are already confirmed MVP requirements.

<a id="mvp-002"></a>

### MVP-002 — Create the React Native/Python monorepo and native build setup

**Order:** 2 · **Parent:** [EP01](#ep01) · **State:** Draft · **Blocked by:** None

Create one React Native app for iOS and Android, the shared TypeScript domain package and FastAPI service.

**Acceptance criteria**

- [ ] Document runtime versions, package management and local iOS/Android setup; provide a reproducible native development build for each platform.
- [ ] Keep domain/parser/store interfaces shared in TypeScript; allow Swift/Kotlin modules and background audio services. Create a provisional native-capable build using Expo development builds/prebuild or bare React Native, then let the audio spike confirm or refine that choice; do not rely on Expo Go to validate native behaviour.
- [ ] Provide lint/typecheck/test/build commands, isolated Python dependencies and environment examples without secrets; preserve schema/contracts/tests.

<a id="mvp-003"></a>

### MVP-003 — Add continuous integration for contracts, models and applications

**Order:** 3 · **Parent:** [EP01](#ep01) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002)

Run the project checks automatically on changes.

**Acceptance criteria**

- [ ] Run TypeScript lint/typecheck/tests, Python checks and the schema suite against isolated SQLite and Postgres databases.
- [ ] Require all optional contract/Postgres checks in CI rather than silently accepting skips; failures produce useful artifacts.
- [ ] Use least-privilege CI credentials and verify no database credentials or test audio enter logs.
- [ ] Build the native app for both platforms in CI where credentials/runners permit; run native-module checks and fail on incompatible native configuration. Keep signing secrets out of logs.

<a id="mvp-004"></a>

### MVP-004 — Review and accept the initial database migrations and contracts

**Order:** 4 · **Parent:** [EP01](#ep01) · **State:** Implemented locally; awaiting review · **Blocked by:** None

Review the schema foundation already present in this checkout; this is review work, not a request to recreate it.

**Acceptance criteria**

- [ ] Approve or amend both migrations, event/voice contracts and docs/data-model.md against the agreed product scope.
- [ ] Reproduce the existing 55 schema/contract checks on clean databases and review row-level security and erasure behaviour.
- [ ] Resolve review findings and record the first accepted schema version before building dependent models.

<a id="mvp-005"></a>

### MVP-005 — Define privacy, consent and data-handling requirements

**Order:** 5 · **Parent:** [EP01](#ep01) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001)

Prepare versioned notices and an implementation checklist for workouts, sharing, STT contributions and AI processing.

**Acceptance criteria**

- [ ] Document the data inventory, DPIA assessment, access/deletion paths and notices appropriate to the intended tester audience.
- [ ] Keep workout operation separate from optional STT improvement consent; define metadata/raw choices, 90-day audio and 12-month metadata ceilings, and withdrawal behaviour.
- [ ] Explain complete-history sharing, provider data terms, local/offline limitations and training withdrawal limits; record review findings before external testing.
- [ ] Separate microphone/recognition permission from contribution consent. Describe active/background/locked-screen listening, visible indicators, pause/end behaviour, and how bounded command clips avoid retaining bystander conversations.

<a id="mvp-006"></a>

### MVP-006 — Inventory iOS/Android devices and native audio requirements

**Order:** 6 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001)

Define the physical iPhone/Android and Bluetooth-earbud matrix for a background-listening MVP.

**Acceptance criteria**

- [ ] Collect OS/device/headset versions and test microphone/recognition permissions, audio routing, music coexistence, local persistence, background execution and screen lock.
- [ ] Identify required native audio modes, Android microphone foreground-service declarations/notification controls, permission flows and current store distribution requirements.
- [ ] Publish the supported-device matrix and minimum OS targets. Initial online sign-in is permitted; foreground-only listening is not an acceptable substitute for the confirmed MVP.

<a id="mvp-065"></a>

### MVP-065 — Prove workout-long native background audio on iOS and Android

**Order:** 7 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-005](#mvp-005), [MVP-006](#mvp-006)

Prototype the native audio path before treating background recognition or an off-the-shelf wrapper as viable.

**Acceptance criteria**

- [ ] On physical devices, start capture while the app is visible, then lock the screen/background it for the agreed workout duration; verify meaningful live audio, lifecycle events and battery/thermal impact.
- [ ] Validate appropriate iOS audio-session/background configuration and Android microphone foreground-service permissions/notification; test phone calls, music, earbuds, OS interruptions and process termination honestly.
- [ ] Record minimum OS versions, native modules/build workflow and a pass/fail gate. Both platforms and locked/background operation are required; report blockers instead of quietly downgrading to foreground-only.

<a id="mvp-007"></a>

### MVP-007 — Spike native SQLite, sync engine and auth together

**Order:** 8 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-004](#mvp-004), [MVP-006](#mvp-006)

Test React Native SQLite, persistence, sync and auth combinations on both platforms before production integration.

**Acceptance criteria**

- [ ] Demonstrate 100 real sets created offline in a native development build surviving app restart and arriving correctly in isolated Postgres after reconnect, including a correction and retry.
- [ ] Check native SDK/module compatibility, local database threading, write-path support, append-only restrictions, authorization, device revocation, hosting, maturity and expected cost.
- [ ] Record the chosen stack, native build workflow and pass/fail decision; identify schema adaptations and whether a custom ingest path is required.

<a id="mvp-008"></a>

### MVP-008 — Select and license the initial exercise catalogue

**Order:** 9 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-004](#mvp-004), [MVP-005](#mvp-005)

Choose an importable dataset covering the MVP strength/cardio scope.

**Acceptance criteria**

- [ ] Record exact dataset version, licence, attribution and redistribution obligations, with source URLs and stable source keys.
- [ ] Check strength, bodyweight, assisted and cardio coverage; list gaps requiring a curated supplement.
- [ ] Prepare a small reproducible import fixture and a mapping to exercises, aliases and measurement defaults.

<a id="mvp-009"></a>

### MVP-009 — Build a consented gym-audio benchmark corpus

**Order:** 10 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-005](#mvp-005), [MVP-006](#mvp-006), [MVP-008](#mvp-008)

Prepare test speech with trusted ground truth for choosing and calibrating recognition.

**Acceptance criteria**

- [ ] Include noisy gyms, supported accents/devices/earbuds, exercise aliases, decimal numbers, units, strength commands and cardio duration/distance.
- [ ] Obtain explicit contribution permission or use purpose-recorded fixtures; keep audio private and separate training/calibration/held-out test samples.
- [ ] Label transcripts and numeric tokens, track provenance and retention, and document reproducible scoring inputs.
- [ ] Include long silences, conversations, music, other speakers, overlapping feedback, pocketed/locked phones and Bluetooth route changes; label negative audio that must never create a command.

<a id="mvp-010"></a>

### MVP-010 — Run the STT bake-off and select the recognition path

**Order:** 11 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-065](#mvp-065), [MVP-009](#mvp-009)

Compare viable on-device approaches on the supported phones and evaluate cloud only if justified.

**Acceptance criteria**

- [ ] Measure numeric/token accuracy, confidently-wrong rate, latency, unavailable/low-confidence share and battery/network impact.
- [ ] If a cloud option is tested, measure recovery and cost, review provider terms, and document separate processing permissions and network failure behaviour.
- [ ] Choose on-device-only or a gated fallback; preserve a manual logging path and document devices where voice is unavailable.
- [ ] Evaluate bounded speech segments from continuous native capture, recognition/task limits and restart gaps on both platforms. Never infer background recognition support from a foreground dictation demo.

<a id="mvp-011"></a>

### MVP-011 — Specify command grammar and ambiguity handling

**Order:** 12 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001), [MVP-008](#mvp-008)

Define supported utterances and the state required to interpret them before implementing the parser.

**Acceptance criteria**

- [ ] Specify start, log, undo, correct and same again, including current exercise/set selection, missing values, units and combined dumbbell weight.
- [ ] Specify cardio, rest timers, add-weight and superset commands; define ambiguity prompts, unsupported requests and safe cancellation.
- [ ] Publish accepted/rejected examples and command-to-event mappings; never guess an exercise or numeric value when context is ambiguous.
- [ ] Starting a workout enables hands-free listening without a per-command button. Define command boundaries and false-trigger handling; any mandatory wake phrase or speaker-enrollment step needs a separate product decision rather than being silently introduced.

<a id="mvp-012"></a>

### MVP-012 — Calibrate confidence thresholds and plausibility policy

**Order:** 13 · **Parent:** [EP02](#ep02) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001), [MVP-010](#mvp-010), [MVP-011](#mvp-011)

Turn the draft bands into a complete, versioned policy based on the benchmark.

**Acceptance criteria**

- [ ] Define every boundary, including exactly 70/80/90/95, missing confidence and below/above-range provider values.
- [ ] Score critical numeric/unit tokens separately; define confirmation, re-ask, check-me and silent-success behaviour with plausibility overrides.
- [ ] Validate plate increments, rep/weight jumps and cardio-specific checks using the held-out corpus; record configuration and selected budgets.
- [ ] Calibrate false activations and accidental writes on negative audio and speech endpoints, not just confidence on expected phrases; set a release threshold using MVP-001.

<a id="mvp-013"></a>

### MVP-013 — Implement shared TypeScript domain types and codecs

**Order:** 14 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-004](#mvp-004)

Create the shared domain model from the accepted event and measurement contracts.

**Acceptance criteria**

- [ ] Type every operation, routine snapshot, set, block, group, timer, preference and identifier with exhaustive event handling.
- [ ] Provide strict runtime codecs with UUID/date-time formats and explicit version rejection; do not trust TypeScript types as input validation.
- [ ] Round-trip representative strength, cardio, superset, routine, undo and restore fixtures without changing IDs, units or timestamps.

<a id="mvp-014"></a>

### MVP-014 — Implement Python dataclasses and API boundary models

**Order:** 15 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-004](#mvp-004)

Create Python domain dataclasses and validated FastAPI request/response models matching the same contracts.

**Acceptance criteria**

- [ ] Cover event variants, snapshots, measurements, identity, shares, consent and voice metadata without accepting unknown contract fields.
- [ ] Keep serialization compatible with TypeScript IDs, nullable fields, timestamps, numbers and schema versions.
- [ ] Run shared valid/invalid fixtures through both languages to catch drift.

<a id="mvp-015"></a>

### MVP-015 — Implement measurement rules and built-in unit conversion

**Order:** 16 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-013](#mvp-013)

Implement shared measurement validation and conversion while preserving entered values.

**Acceptance criteria**

- [ ] Support seeded strength/cardio quantities, kg/lb and km/miles; enforce finite numbers, integer counts, range limits and one value per measurement ID.
- [ ] Validate units against accessible definitions and treat custom units as nonconvertible unless a conversion is explicitly defined.
- [ ] Test combined dumbbell weight, assistance, bodyweight, decimal weights, duration/distance and historical snapshots after catalogue edits.

<a id="mvp-016"></a>

### MVP-016 — Validate complete commands and domain references

**Order:** 17 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-011](#mvp-011), [MVP-013](#mvp-013), [MVP-015](#mvp-015)

Validate complete atomic operation lists against stream state before persistence.

**Acceptance criteria**

- [ ] Check stream kind/creation, accessible exercise/measurement IDs, parent-child links, groups, set statuses and timestamps.
- [ ] Validate correction lineage, undo/restore targets, request size/operation limits and Lamport advancement; reject the whole command on failure.
- [ ] Cover template ID remapping, missing parents, archived definitions and attempts to reference another user’s private data.

<a id="mvp-017"></a>

### MVP-017 — Implement server validation parity

**Order:** 18 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-014](#mvp-014), [MVP-016](#mvp-016)

Enforce the same domain rules at the trusted server boundary.

**Acceptance criteria**

- [ ] Use shared cross-language cases for measurement semantics, event versioning, references, correction lineage and malformed payloads.
- [ ] Resolve ownership and device state from authenticated context rather than accepting client claims.
- [ ] Return stable validation errors without storing rejected events or leaking private reference data.

<a id="mvp-018"></a>

### MVP-018 — Implement deterministic replay, undo and conflict projections

**Order:** 19 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-013](#mvp-013), [MVP-016](#mvp-016)

Build the pure event projector that computes current state from immutable history.

**Acceptance criteria**

- [ ] Replay by the documented total order with atomic commands, latest undo/restore toggles, correction lineage, hidden descendants and archive/restore.
- [ ] Preserve distinct offline sets, deterministic equal-position ordering and routine snapshots; surface competing versions with a review flag.
- [ ] Test shuffled delivery, duplicates, delayed dependencies, correction/undo/restore sequences, concurrent edits and full rebuild equivalence.

<a id="mvp-019"></a>

### MVP-019 — Compile user actions into atomic event commands

**Order:** 20 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-011](#mvp-011), [MVP-015](#mvp-015), [MVP-016](#mvp-016), [MVP-018](#mvp-018)

Create command handlers shared by manual and voice input.

**Acceptance criteria**

- [ ] Implement core start/log/correct/undo/same-again actions without mutable updates to event history.
- [ ] Create fresh IDs for repeated sets and snapshot-derived entities; persist complete resolved measurements rather than replay-dependent increments.
- [ ] Keep conflict resolution explicit and verify that an invalid multi-operation command produces no partial state change.

<a id="mvp-020"></a>

### MVP-020 — Define the WorkoutStore repository interface

**Order:** 21 · **Parent:** [EP03](#ep03) · **State:** Draft · **Blocked by:** [MVP-013](#mvp-013), [MVP-018](#mvp-018), [MVP-019](#mvp-019)

Expose the domain through an engine-independent storage boundary.

**Acceptance criteria**

- [ ] Define append/idempotent retry, reads/subscriptions, stream history, conflict review, local readiness and sync state.
- [ ] Separate authoritative events from disposable projections and expose catalogue/preferences through explicit interfaces.
- [ ] Provide a small fake implementation and contract tests usable by client UI without importing sync-vendor code.

<a id="mvp-021"></a>

### MVP-021 — Bootstrap durable SQLite and local migration handling

**Order:** 22 · **Parent:** [EP04](#ep04) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-004](#mvp-004), [MVP-007](#mvp-007)

Implement the selected native SQLite adapter and versioned migrations.

**Acceptance criteria**

- [ ] Enable foreign keys on every connection, track migration versions and recover from interrupted upgrades.
- [ ] Prove persistence across background/foreground transitions, process termination and app upgrades; handle full storage, device protection and failed writes without pretending data is safe.
- [ ] Serialize JavaScript/native/background database access and protect against incompatible app versions; provide recovery without silent deletion.

<a id="mvp-022"></a>

### MVP-022 — Implement the local WorkoutStore and projection queries

**Order:** 23 · **Parent:** [EP04](#ep04) · **State:** Draft · **Blocked by:** [MVP-018](#mvp-018), [MVP-019](#mvp-019), [MVP-020](#mvp-020), [MVP-021](#mvp-021)

Persist commands and derived views atomically in SQLite.

**Acceptance criteria**

- [ ] Provide current workout, history, routine and conflict queries/subscriptions and rebuild projections from immutable events.
- [ ] Persist device identity, sequence and Lamport clock atomically with accepted writes; serialize UI/audio/background writers and make retries idempotent.
- [ ] Run repository contract tests against actual SQLite with crashes/restarts, failed writes and 100 offline sets.

<a id="mvp-023"></a>

### MVP-023 — Import and cache catalogue, aliases and custom measurements

**Order:** 24 · **Parent:** [EP04](#ep04) · **State:** Draft · **Blocked by:** [MVP-008](#mvp-008), [MVP-015](#mvp-015), [MVP-021](#mvp-021)

Make the exercise catalogue and user customizations available offline.

**Acceptance criteria**

- [ ] Import the licensed dataset reproducibly with provenance, aliases and default measurements; apply updates without changing IDs.
- [ ] Support personal exercise/alias/measurement creation and archival, and personal copies of global exercise defaults.
- [ ] Keep snapshots valid after edits; search by supported aliases without exposing another account’s catalogue.

<a id="mvp-024"></a>

### MVP-024 — Build the FastAPI application and service configuration

**Order:** 25 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-007](#mvp-007), [MVP-014](#mvp-014)

Create the deployable API skeleton around the selected infrastructure.

**Acceptance criteria**

- [ ] Provide configuration validation, dependency wiring, health/readiness endpoints, stable error responses and request correlation.
- [ ] Configure development origins, production transport and bounded requests; redact credentials and voice content from logs.
- [ ] Run a local service with isolated integration-test configuration and no production secrets.

<a id="mvp-025"></a>

### MVP-025 — Apply server migrations and least-privilege database roles

**Order:** 26 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-003](#mvp-003), [MVP-004](#mvp-004), [MVP-007](#mvp-007), [MVP-024](#mvp-024)

Run migrations through a versioned deployment path and provision runtime/service privileges.

**Acceptance criteria**

- [ ] Apply accepted schema adaptations from the sync spike to a clean Postgres database and verify upgrade/version handling.
- [ ] Use non-owner runtime roles without BYPASSRLS; set verified user identity transaction-locally and test connection-pool identity reset.
- [ ] Keep migration, background-service and client permissions separate; test owner, recipient, stranger and unauthenticated access.

<a id="mvp-026"></a>

### MVP-026 — Implement sign-in, identity mapping and device sessions

**Order:** 27 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-005](#mvp-005), [MVP-007](#mvp-007), [MVP-025](#mvp-025)

Connect the selected auth provider to internal users and installation identities.

**Acceptance criteria**

- [ ] Validate issuer/audience/expiry, map provider subject to users and register/revoke devices using trusted context.
- [ ] Support initial online sign-in, session refresh, offline session policy and safe sign-out/account switching without data leakage.
- [ ] Block revoked devices and unauthorized writes; document how unsynced edits are handled when a session expires or a device is revoked.

<a id="mvp-027"></a>

### MVP-027 — Implement authenticated event ingest or engine write adapter

**Order:** 28 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-017](#mvp-017), [MVP-025](#mvp-025), [MVP-026](#mvp-026)

Enforce accepted command semantics on the chosen server write path.

**Acceptance criteria**

- [ ] Accept identical retries and reject changed duplicates; validate actor, device, owner, event version and domain rules before insert.
- [ ] Store commands atomically and handle out-of-order dependencies explicitly without accepting half a command.
- [ ] If the sync engine supplies writes, integrate these checks there instead of building a redundant public endpoint; test rejection paths end to end.

<a id="mvp-028"></a>

### MVP-028 — Implement account bootstrap and reference-data sync

**Order:** 29 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-023](#mvp-023), [MVP-026](#mvp-026)

Synchronize device/user bootstrap, catalogue versions, custom data and preferences.

**Acceptance criteria**

- [ ] Download only authorized reference data before offline use and upload custom definitions before dependent events.
- [ ] Define conflicts for mutable personal catalogue/preferences, archive propagation and stale-version recovery.
- [ ] Namespace local caches by account; store session credentials using platform-backed secure storage and prevent an account switch from reusing private data.

<a id="mvp-029"></a>

### MVP-029 — Implement event replication and client sync state

**Order:** 30 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-007](#mvp-007), [MVP-022](#mvp-022), [MVP-027](#mvp-027), [MVP-028](#mvp-028)

Connect local events to Postgres through the chosen engine.

**Acceptance criteria**

- [ ] Retry with stable IDs, scope pulls to the authorized account and fetch dependencies before dependent operations.
- [ ] Handle reconnect, partial delivery, pagination/cursors, token refresh, exponential backoff and stalled queues without discarding local work.
- [ ] Expose pending/synced/error state and rebuild projections after incoming events; support archive propagation and schema compatibility checks.
- [ ] Treat background event persistence as independent of network availability: capture/log locally and sync when the OS/network permit. Do not depend on JavaScript timers staying active while backgrounded.

<a id="mvp-030"></a>

### MVP-030 — Verify real offline and multi-device convergence

**Order:** 31 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-029](#mvp-029)

Prove the production integration passes the spike’s acceptance test.

**Acceptance criteria**

- [ ] Create 100 real sets offline in native iOS/Android builds, terminate/reopen the app, reconnect and verify exactly those sets/history in Postgres and on a second device.
- [ ] Cover duplicate sends, interrupted batches, clock skew, delayed corrections/undo, concurrent edits and reconnect after device revocation.
- [ ] Compare rebuilt projections, preserve conflicting values for review and prove account isolation; cover writes arriving from background listening while the UI is suspended.

<a id="mvp-031"></a>

### MVP-031 — Implement workout rules and personal-record detection

**Order:** 32 · **Parent:** [EP05](#ep05) · **State:** Draft · **Blocked by:** [MVP-015](#mvp-015), [MVP-018](#mvp-018), [MVP-027](#mvp-027)

Compute validated workout summaries and basic records from accepted current state.

**Acceptance criteria**

- [ ] Define supported PR comparisons for strength/cardio and avoid comparing incompatible custom units or materially different exercises.
- [ ] Recompute after corrections, undo, archival and incoming sync; avoid duplicate records on retries.
- [ ] Test bodyweight/assistance, tied records, unit conversion and invalid outlier measurements; defer speculative coaching metrics.

<a id="mvp-066"></a>

### MVP-066 — Implement native continuous capture and speech segmentation

**Order:** 33 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-065](#mvp-065), [MVP-010](#mvp-010), [MVP-013](#mvp-013)

Capture workout audio in the native layer and produce bounded utterances without a per-command tap.

**Acceptance criteria**

- [ ] Use native audio buffers with speech activity detection, endpointing and bounded in-memory pre-roll; tolerate silence/noise and define maximum segment duration.
- [ ] Tag segments with session/workout IDs, preserve order, apply backpressure and discard stale/overlapping segments; avoid an unbounded audio or JavaScript event queue.
- [ ] Discard ambient/silent/rejected buffers promptly; retain eligible command clips only through the separate contribution-consent path. Test segmentation, no-speech, noise and continuous-session resource use.

<a id="mvp-032"></a>

### MVP-032 — Implement native recognition adapters and normalized speech results

**Order:** 34 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-065](#mvp-065), [MVP-010](#mvp-010), [MVP-013](#mvp-013)

Wrap the selected recognizer behind SpeechRecognizer for bounded speech segments from a long-lived native audio session.

**Acceptance criteria**

- [ ] Expose start/stop/cancel and typed partial/final/error results with segment identity, normalized token confidence and explicit missing confidence.
- [ ] Handle recognizer time/task limits, restart gaps, callback duplication and stale results across sessions; implement only behaviour proven on both target platforms.
- [ ] Keep audio ephemeral without contribution consent. Implement cloud fallback only if the bake-off justifies it and processing terms/choice are satisfied; never stream an entire workout to the cloud by default.

<a id="mvp-033"></a>

### MVP-033 — Implement the deterministic core command parser

**Order:** 35 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-011](#mvp-011), [MVP-013](#mvp-013), [MVP-015](#mvp-015), [MVP-023](#mvp-023)

Parse start/log/undo/correct/same-again utterances into typed intentions.

**Acceptance criteria**

- [ ] Resolve aliases and current context; parse supported units, decimals, cardio duration/distance and numeric tokens.
- [ ] Return ambiguity/missing-value requests rather than inventing data; do not call an LLM to guess command values.
- [ ] Run grammar fixtures and corpus regression cases across the shared TypeScript package, including unsupported language/input.

<a id="mvp-034"></a>

### MVP-034 — Implement confidence, plausibility and confirmation state

**Order:** 36 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-012](#mvp-012), [MVP-016](#mvp-016), [MVP-019](#mvp-019), [MVP-032](#mvp-032), [MVP-033](#mvp-033)

Gate parsed commands before any write using the calibrated policy.

**Acceptance criteria**

- [ ] Implement all threshold boundaries, missing confidence, numeric plausibility, re-ask, confirm, check-me and silent-success paths.
- [ ] Persist only after the required confirmation, cancel safely and prevent repeated recognizer callbacks from duplicating a command.
- [ ] Test pending confirmation through new speech, timeout, app interruption and user correction; keep thresholds versioned and configurable.
- [ ] Tie every candidate and confirmation to its workout, listening session and utterance segment; debounce overlapping partial/final results and reject late callbacks after pause, end or account change.

<a id="mvp-035"></a>

### MVP-035 — Implement on-device feedback and earbuds behaviour

**Order:** 37 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-006](#mvp-006), [MVP-032](#mvp-032), [MVP-034](#mvp-034)

Provide spoken confirmations and short success/error cues with visual alternatives.

**Acceptance criteria**

- [ ] Use on-device TTS where supported and offer mute/volume-friendly controls and accessible text feedback.
- [ ] Prevent synthesized speech/beeps from being parsed as user commands; interrupt/cancel feedback safely.
- [ ] Validate earbuds routing, audio focus and confirmation latency on supported phones, with a screen fallback when routing cannot be controlled.
- [ ] Test simultaneous music and Bluetooth input/output changes, TTS self-trigger prevention, phone/Siri/assistant interruptions and audible confirmation while screen-locked on each supported platform.

<a id="mvp-036"></a>

### MVP-036 — Add rest, weight-adjustment and superset voice commands

**Order:** 38 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-019](#mvp-019), [MVP-033](#mvp-033), [MVP-034](#mvp-034)

Extend the core parser/command compiler once the core five commands are stable.

**Acceptance criteria**

- [ ] Implement rest start/cancel, add a specified weight in the correct unit, and superset creation/logging with explicit exercise context.
- [ ] Persist resolved full measurements and atomic multi-entity commands; handle ambiguous targets through confirmation.
- [ ] Add noisy-utterance and regression fixtures proving advanced commands do not change core grammar behaviour.

<a id="mvp-037"></a>

### MVP-037 — Build the React Native app shell and offline navigation

**Order:** 39 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-002](#mvp-002), [MVP-006](#mvp-006), [MVP-021](#mvp-021)

Create the native iOS/Android app shell, lifecycle integration and first-run experience.

**Acceptance criteria**

- [ ] Provide native navigation, icons/splash, offline startup after first sign-in, deep-link/auth-return handling and accessible layouts on both platforms.
- [ ] Integrate microphone/speech permission explanations and a truthful listening/paused/interrupted state. Keep UI lifecycle separate from the native audio session so backgrounding need not stop a workout.
- [ ] Handle app upgrades, safe areas, keyboards, Android Back and OS permission changes without corrupting or deleting unsynced data.

<a id="mvp-038"></a>

### MVP-038 — Build sign-in, account switching and unit settings

**Order:** 40 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-026](#mvp-026), [MVP-028](#mvp-028), [MVP-037](#mvp-037)

Let testers establish a private account and choose their logging units.

**Acceptance criteria**

- [ ] Implement selected-provider sign-in/out, refresh/recovery states and the documented offline session policy.
- [ ] Expose kg/lb and km/miles preferences and explain combined external dumbbell weight at first use and relevant inputs.
- [ ] Prevent account switching from exposing prior data; warn about unsynced work and use the approved recovery path.
- [ ] Microphone permission enables workout listening; optional metadata/raw contribution consent remains independent. Permission denial keeps manual logging available and provides a clear way to enable voice later.

<a id="mvp-039"></a>

### MVP-039 — Build manual current-workout and strength/cardio logging

**Order:** 41 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-019](#mvp-019), [MVP-022](#mvp-022), [MVP-023](#mvp-023), [MVP-038](#mvp-038)

Deliver a complete manual path independently of recognition.

**Acceptance criteria**

- [ ] Start/end/resume/abandon a workout; add repeated exercise blocks and log relevant strength/cardio measurements and set types.
- [ ] Allow targets/actuals, notes, optional RPE/RIR and timestamps; show local-save failures and sync state truthfully.
- [ ] Use the same command handlers as voice, with accessible numeric entry, unit labels and offline persistence.
- [ ] Starting a workout requests permission if needed and starts its native listening session; ending/abandoning stops microphone capture and pending recognition. Resuming a paused session is explicit and visible.

<a id="mvp-040"></a>

### MVP-040 — Build history, corrections, undo/restore and conflict review

**Order:** 42 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-022](#mvp-022), [MVP-029](#mvp-029), [MVP-031](#mvp-031), [MVP-039](#mvp-039)

Expose current results and recoverable history without rewriting events.

**Acceptance criteria**

- [ ] Browse workouts and summaries; correct sets, undo/restore complete commands and archive/restore workouts.
- [ ] Review check-me entries and competing offline versions with an explicit resolution command and preserved provenance.
- [ ] Test projection refresh after incoming sync and ensure an action never silently edits the wrong active workout.

<a id="mvp-041"></a>

### MVP-041 — Build routines, supersets and workout-from-template

**Order:** 43 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-019](#mvp-019), [MVP-022](#mvp-022), [MVP-023](#mvp-023), [MVP-039](#mvp-039)

Let users plan reusable workouts and execute independent copies.

**Acceptance criteria**

- [ ] Create/edit/archive routines with target sets/reps/weight/duration/distance/rest and superset/circuit grouping.
- [ ] Start a workout from a frozen snapshot with remapped IDs and planned sets; later routine edits never change the workout.
- [ ] Provide ordering, repeated exercises and progression through grouped sets while offline; undo a grouped command atomically.

<a id="mvp-042"></a>

### MVP-042 — Build custom exercise, alias and measurement settings

**Order:** 44 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-023](#mvp-023), [MVP-028](#mvp-028), [MVP-039](#mvp-039)

Expose the agreed customization support in the client.

**Acceptance criteria**

- [ ] Create personal exercises, aliases and numeric measurement definitions with allowed units/ranges and default field selection.
- [ ] Customize global defaults through a personal copy; support archival without rewriting historical labels or values.
- [ ] Validate duplicate/invalid fields, explain unsupported custom-unit conversions and show sync outcomes.

<a id="mvp-067"></a>

### MVP-067 — Implement the native workout listening lifecycle

**Order:** 45 · **Parent:** [EP06](#ep06) · **State:** Draft · **Blocked by:** [MVP-019](#mvp-019), [MVP-066](#mvp-066), [MVP-032](#mvp-032), [MVP-037](#mvp-037)

Own the microphone/session lifecycle across native background operation and React Native UI transitions.

**Acceptance criteria**

- [ ] Start after an authorized foreground workout-start action and keep native capture/processing alive through screen lock/background; implement required Android foreground service controls and iOS audio-session configuration.
- [ ] Model starting/listening/processing/confirming/paused/interrupted/stopping/error with visible state. Pause/end/logout revoke the session, release resources and reject late callbacks; route/OS interruptions require honest status and safe recovery.
- [ ] Persist accepted commands even when the JS UI is suspended using a proven worker/native handoff to the serialized store; test no auto-restart after explicit stop, force-quit or reboot and require explicit safe recovery after process death.

<a id="mvp-043"></a>

### MVP-043 — Integrate automatic workout listening, confirmation and review

**Order:** 46 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-034](#mvp-034), [MVP-035](#mvp-035), [MVP-036](#mvp-036), [MVP-039](#mvp-039), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-067](#mvp-067)

Make hands-free listening the default active-workout experience in the native app.

**Acceptance criteria**

- [ ] Start listening automatically after Start workout and required permission; accept subsequent spoken commands without holding/tapping a microphone button. Continue while screen-locked or backgrounded.
- [ ] Show listening/processing/confirming/saved/paused/interrupted states, offer pause/resume and a manual fallback, and stop capture on workout end, sign-out or explicit stop.
- [ ] Handle exercise context, core/advanced commands, spoken confirmations and check-me flags through shared command handlers; reject stale/duplicate segments and commands after the workout ends.

<a id="mvp-044"></a>

### MVP-044 — Build native rest timers and background alerts

**Order:** 47 · **Parent:** [EP07](#ep07) · **State:** Draft · **Blocked by:** [MVP-019](#mvp-019), [MVP-036](#mvp-036), [MVP-037](#mvp-037), [MVP-039](#mvp-039)

Display and control timers using persisted instants with OS-supported notifications where needed.

**Acceptance criteria**

- [ ] Start/cancel/complete timers manually or by voice and restore remaining time after backgrounding, app restart and timezone changes.
- [ ] Use native scheduling/alerts appropriate to each OS and granted notification permissions; do not rely on suspended JavaScript timers or claim guaranteed execution after force-stop.
- [ ] Coordinate timer sounds/notifications with audio capture and TTS so alerts cannot create workout commands; reconcile incoming timer edits.

<a id="mvp-045"></a>

### MVP-045 — Implement owner-controlled read-only share APIs

**Order:** 48 · **Parent:** [EP08](#ep08) · **State:** Draft · **Blocked by:** [MVP-005](#mvp-005), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-027](#mvp-027)

Grant and revoke access to workouts/routines for selected existing users.

**Acceptance criteria**

- [ ] Authorize every share/revoke operation as owner; locate recipients without exposing an unrestricted user directory.
- [ ] Enforce read-only access to the shared stream/history and exclude voice samples, private catalogue rows and other streams.
- [ ] Test recipient, stranger, revoked grant and forged owner cases through actual API/database roles.

<a id="mvp-046"></a>

### MVP-046 — Build sharing controls and online shared views

**Order:** 49 · **Parent:** [EP08](#ep08) · **State:** Draft · **Blocked by:** [MVP-037](#mvp-037), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-045](#mvp-045)

Let users share and inspect workouts/routines with clear access boundaries.

**Acceptance criteria**

- [ ] Show the recipient list, grant/revoke actions and an explicit complete-history/notes disclosure before sharing.
- [ ] Provide a read-only recipient view with snapshotted exercise/measurement names and clear online/error/revoked states.
- [ ] Do not persist received shared streams in the owner database; clear in-memory views on revocation/account change and explain downloaded-copy limitations.

<a id="mvp-047"></a>

### MVP-047 — Implement contribution consent API and settings UI

**Order:** 50 · **Parent:** [EP09](#ep09) · **State:** Draft · **Blocked by:** [MVP-005](#mvp-005), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-037](#mvp-037), [MVP-038](#mvp-038)

Offer no contribution by default, metadata contribution, or raw-plus-metadata contribution for STT improvement.

**Acceptance criteria**

- [ ] Use versioned explicit notices, server timestamps and auditable grants; level changes withdraw the old grant and create a new one atomically.
- [ ] Let users refuse/withdraw without disabling workouts or on-device recognition; show retention periods and purpose.
- [ ] Expose authoritative consent status to the client and reject stale offline permission for server retention.

<a id="mvp-048"></a>

### MVP-048 — Implement private audio/metadata capture and upload

**Order:** 51 · **Parent:** [EP09](#ep09) · **State:** Draft · **Blocked by:** [MVP-014](#mvp-014), [MVP-024](#mvp-024), [MVP-032](#mvp-032), [MVP-047](#mvp-047)

Store opted-in speech contributions with reviewed metadata contracts and private object references.

**Acceptance criteria**

- [ ] Validate consent at capture/upload and enforce metadata-only versus raw; validate timestamps, metadata shape, media type, size and digest.
- [ ] Use private encrypted object storage, short-lived authorized upload/download access and unique nonreused object keys; keep identifiers out of filenames.
- [ ] Handle cancellation, interrupted uploads, orphan cleanup, offline consent uncertainty and retention deadlines without collecting unconsented data.
- [ ] Only bounded eligible utterance clips may be contributed after segmentation and opt-in; no default full-workout recording, rolling ambient archive or persistent pre-roll. Clip retention must not retain unrelated speech merely because listening is active.

<a id="mvp-049"></a>

### MVP-049 — Implement retention, withdrawal and object-deletion workers

**Order:** 52 · **Parent:** [EP09](#ep09) · **State:** Draft · **Blocked by:** [MVP-025](#mvp-025), [MVP-047](#mvp-047), [MVP-048](#mvp-048)

Connect SQL expiry and erasure outboxes to reliable removal of external objects.

**Acceptance criteria**

- [ ] Expire raw audio by 90 days and metadata by 12 months or shorter chosen periods; clean abandoned uploads and never reset capture-based expiry on retry.
- [ ] Process deletion jobs idempotently with retry/monitoring, invalidate tracked exports and persist jobs through account deletion.
- [ ] Race-test withdrawal/upload/export and worker failures; enforce consent/expiry again when serving or consuming contributions.

<a id="mvp-050"></a>

### MVP-050 — Implement account erasure and device/cache revocation

**Order:** 53 · **Parent:** [EP09](#ep09) · **State:** Draft · **Blocked by:** [MVP-026](#mvp-026), [MVP-028](#mvp-028), [MVP-029](#mvp-029), [MVP-045](#mvp-045), [MVP-049](#mvp-049)

Provide a complete user-facing removal path across auth, application storage and devices.

**Acceptance criteria**

- [ ] Authorize and confirm destructive account removal; coordinate provider identity/session revocation, server data/shares and queued external object deletion.
- [ ] Purge local account caches and pending contribution audio; block stale revoked devices from reuploading erased data.
- [ ] Document unsynced-work consequences, remote offline-device limitations, backup expiry and an auditable erasure procedure without retaining erased content.
- [ ] Stop and release the native microphone/audio service before account erasure or sign-out, cancel pending recognizer results and purge any in-memory/temporary clips.

<a id="mvp-051"></a>

### MVP-051 — Prepare reviewed STT examples and consent-gated dataset exports

**Order:** 54 · **Parent:** [EP09](#ep09) · **State:** Draft · **Blocked by:** [MVP-005](#mvp-005), [MVP-048](#mvp-048), [MVP-049](#mvp-049)

Make contributed speech useful for later improvement without building a model-training platform.

**Acceptance criteria**

- [ ] Provide a restricted internal path to attach reviewed transcripts/number labels with provenance; separate labels from predictions.
- [ ] Export only currently authorized, unexpired samples with complete sample-to-export membership, bounded expiry and private access.
- [ ] Recheck consent before dataset use, invalidate/delete affected exports after withdrawal and document future model-lineage/retraining obligations.

<a id="mvp-052"></a>

### MVP-052 — Verify consent and voice-data lifecycle end to end

**Order:** 55 · **Parent:** [EP09](#ep09) · **State:** Draft · **Blocked by:** [MVP-043](#mvp-043), [MVP-047](#mvp-047), [MVP-048](#mvp-048), [MVP-049](#mvp-049), [MVP-050](#mvp-050), [MVP-051](#mvp-051)

Prove the two consent levels and default-off path using the actual client/API/storage integration.

**Acceptance criteria**

- [ ] Exercise no-consent, metadata-only, raw, level downgrade and withdrawal with online/offline clients and retry races.
- [ ] Confirm no forbidden transcripts/audio in logs, workout events, shares or cross-account caches, and verify physical object deletion completes.
- [ ] Test sample/export expiry and account erasure with clock-controlled fixtures; record remaining backup/device limitations.
- [ ] Run background/locked-screen sessions for every consent level; verify continuous listening does not imply continuous recording/upload and that pause/end immediately stop processing new audio.

<a id="mvp-053"></a>

### MVP-053 — Define AI coach scope, provider interface and data terms

**Order:** 56 · **Parent:** [EP10](#ep10) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001), [MVP-005](#mvp-005), [MVP-014](#mvp-014), [MVP-024](#mvp-024)

Keep the original AI coach feature bounded and explicit about what data leaves the app.

**Acceptance criteria**

- [ ] Define supported workout questions, exclusions, failure behaviour and provider-neutral request/response models.
- [ ] Review provider retention/training terms and the required processing notice/choice independently from optional STT contribution consent.
- [ ] Define request budgets, timeouts and redacted telemetry; do not add human coach accounts, teams or autonomous workout edits.

<a id="mvp-054"></a>

### MVP-054 — Implement coach context and authenticated API

**Order:** 57 · **Parent:** [EP10](#ep10) · **State:** Draft · **Blocked by:** [MVP-017](#mvp-017), [MVP-026](#mvp-026), [MVP-029](#mvp-029), [MVP-031](#mvp-031), [MVP-053](#mvp-053)

Answer coaching requests using owned recent history plus the latest local unsynced sets.

**Acceptance criteria**

- [ ] Validate and bound client context; reconcile local event IDs with synced history without duplication or accepting foreign user data.
- [ ] Use the provider interface with timeouts, rate limits, cancellation and safe unavailable/offline responses.
- [ ] Return advice without mutating workout events or sending raw voice/transcripts unless separately authorized for that purpose.

<a id="mvp-055"></a>

### MVP-055 — Evaluate coach responses and safety boundaries

**Order:** 58 · **Parent:** [EP10](#ep10) · **State:** Draft · **Blocked by:** [MVP-054](#mvp-054)

Build a small representative evaluation suite before exposing the coach to testers.

**Acceptance criteria**

- [ ] Cover inaccurate numbers, missing history, ambiguous exercises, unsafe requests, medical questions and prompt injection in workout notes.
- [ ] Check grounded use of recent local/synced sets, unsupported claims and defined refusal/escalation behaviour.
- [ ] Agree a pass threshold and block pilot access on evaluation failures; include provider/network error cases.

<a id="mvp-056"></a>

### MVP-056 — Build the coach UI and processing choice

**Order:** 59 · **Parent:** [EP10](#ep10) · **State:** Draft · **Blocked by:** [MVP-037](#mvp-037), [MVP-039](#mvp-039), [MVP-053](#mvp-053), [MVP-054](#mvp-054), [MVP-055](#mvp-055)

Expose bounded coaching within the workout experience.

**Acceptance criteria**

- [ ] Show the processing disclosure/choice, input, response, loading/cancel states and relevant history context.
- [ ] Provide honest offline/unavailable states without blocking logging; preserve workout data if a request fails.
- [ ] Keep advice distinct from recorded facts and require normal user commands for any workout changes.

<a id="mvp-057"></a>

### MVP-057 — Instrument privacy-preserving MVP metrics

**Order:** 60 · **Parent:** [EP11](#ep11) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001), [MVP-005](#mvp-005), [MVP-024](#mvp-024), [MVP-034](#mvp-034), [MVP-039](#mvp-039)

Measure the success criteria without accidentally collecting unconsented speech.

**Acceptance criteria**

- [ ] Define log/confirm/re-ask/correct outcomes, latency, sync failures and device capability buckets with stable event names.
- [ ] Derive correctness from ground-truth pilot review rather than treating accepted transcripts as truth; keep optional voice contributions separate.
- [ ] Redact inputs, minimize identifiers, set metric retention and verify errors never include tokens, audio or secrets.

<a id="mvp-058"></a>

### MVP-058 — Deploy the tester backend and distribute signed native builds

**Order:** 61 · **Parent:** [EP11](#ep11) · **State:** Draft · **Blocked by:** [MVP-003](#mvp-003), [MVP-007](#mvp-007), [MVP-024](#mvp-024), [MVP-025](#mvp-025), [MVP-026](#mvp-026), [MVP-037](#mvp-037), [MVP-047](#mvp-047), [MVP-048](#mvp-048)

Provision the isolated backend and distribute real installable iOS/Android tester builds.

**Acceptance criteria**

- [ ] Provision services/secrets and release configuration with isolated credentials, migrations, costs and backend rollback; create signed iOS/Android build profiles.
- [ ] Configure native auth return URLs, TLS API/sync endpoints, private object access and microphone/background declarations; distribute through TestFlight and the selected Android tester channel.
- [ ] Install release-equivalent builds on real devices and smoke-test sign-in, workout-triggered listening, locked/background local logging and sync; meet platform disclosure/review requirements for microphone use.

<a id="mvp-059"></a>

### MVP-059 — Verify backups, restore, app upgrades and recovery

**Order:** 62 · **Parent:** [EP11](#ep11) · **State:** Draft · **Blocked by:** [MVP-021](#mvp-021), [MVP-029](#mvp-029), [MVP-049](#mvp-049), [MVP-050](#mvp-050), [MVP-058](#mvp-058)

Prove operational recovery preserves events and privacy state.

**Acceptance criteria**

- [ ] Restore Postgres into isolation and rebuild projections; verify consent withdrawals/deletion jobs are replayed before restored data is served.
- [ ] Test native app/client-server schema upgrades, interrupted migration and signed-build rollout with pending offline edits and active-workout recovery; stop microphone use when a process/session cannot be safely resumed.
- [ ] Document recovery ownership, backup retention, failure alerts and procedures for unsynced local data without silent destructive resets.

<a id="mvp-068"></a>

### MVP-068 — Soak-test continuous listening and accidental-command prevention

**Order:** 63 · **Parent:** [EP11](#ep11) · **State:** Draft · **Blocked by:** [MVP-035](#mvp-035), [MVP-043](#mvp-043), [MVP-058](#mvp-058)

Prove that full-session hands-free operation is reliable and bounded before the pilot.

**Acceptance criteria**

- [ ] Run full workout-length signed builds on both platforms, including locked/background states, silence, music, bystanders, pocketed phones and Bluetooth transitions.
- [ ] Measure false activations/writes, missed/duplicate commands, session gaps, latency, memory, battery and thermal impact against MVP-001; verify TTS/alerts cannot self-trigger logs.
- [ ] Test denied/revoked permissions, network loss, recognizer/task rollover, app/OS interruption and stop/end cleanup. Keep background/locked-screen failures as release blockers.

<a id="mvp-060"></a>

### MVP-060 — Run full product and authorization integration tests

**Order:** 64 · **Parent:** [EP11](#ep11) · **State:** Draft · **Blocked by:** [MVP-030](#mvp-030), [MVP-040](#mvp-040), [MVP-041](#mvp-041), [MVP-042](#mvp-042), [MVP-043](#mvp-043), [MVP-044](#mvp-044), [MVP-046](#mvp-046), [MVP-052](#mvp-052), [MVP-056](#mvp-056), [MVP-057](#mvp-057), [MVP-058](#mvp-058), [MVP-068](#mvp-068)

Exercise the complete MVP flows on the deployed tester stack.

**Acceptance criteria**

- [ ] Cover sign-in, offline strength/cardio logging, routines, grouped sets, all commands, correction/undo/restore, PRs, sync, sharing, coach and contribution choices.
- [ ] Attempt cross-user/recipient writes, forged device/owner IDs, replayed requests and revoked-device/share access through real runtime credentials.
- [ ] Include failed storage/network/provider paths and confirm no feature can erase unrelated local work or expose another account.
- [ ] Verify workout-start/pause/resume/end capture ownership, locked-screen/background command logging, permission revocation, OS audio interruption and no listening outside an active authorized workout.

<a id="mvp-061"></a>

### MVP-061 — Verify real-phone usability, accessibility and performance

**Order:** 65 · **Parent:** [EP11](#ep11) · **State:** Draft · **Blocked by:** [MVP-006](#mvp-006), [MVP-035](#mvp-035), [MVP-043](#mvp-043), [MVP-044](#mvp-044), [MVP-046](#mvp-046), [MVP-056](#mvp-056), [MVP-058](#mvp-058), [MVP-060](#mvp-060)

Validate signed native iOS/Android builds under actual gym/device constraints.

**Acceptance criteria**

- [ ] Test the supported phone/OS/earbud matrix in noise with music, locked/background sessions, permission denial, phone/assistant interruption, route changes and weak/offline networks.
- [ ] Check VoiceOver/TalkBack, focus/touch targets, text scaling, visual/spoken alternatives, decimal entry, native notification controls and visible microphone-state accuracy.
- [ ] Measure latency, missed/duplicate/false commands per hour, battery, thermal/storage impact and long histories for full workout lengths; close blockers on both platforms.

<a id="mvp-062"></a>

### MVP-062 — Prepare pilot recruitment, onboarding and readiness review

**Order:** 66 · **Parent:** [EP12](#ep12) · **State:** Draft · **Blocked by:** [MVP-001](#mvp-001), [MVP-005](#mvp-005), [MVP-059](#mvp-059), [MVP-060](#mvp-060), [MVP-061](#mvp-061)

Prepare a controlled gym pilot against the agreed acceptance contract.

**Acceptance criteria**

- [ ] Recruit the agreed tester cohort, obtain the appropriate notices/choices and record supported devices and test duration.
- [ ] Provide TestFlight/Android installation, microphone/background permission, listening pause/resume, combined-weight, correction/review, offline and feedback instructions; establish support and incident handling.
- [ ] Check release gates and known limitations, freeze the pilot build and confirm no required backlog item is left without acceptance evidence.

<a id="mvp-063"></a>

### MVP-063 — Run the gym pilot and collect reviewed outcomes

**Order:** 67 · **Parent:** [EP12](#ep12) · **State:** Draft · **Blocked by:** [MVP-057](#mvp-057), [MVP-062](#mvp-062)

Use the installed app in real sessions and record the agreed product outcomes.

**Acceptance criteria**

- [ ] Collect enough strength/cardio, core/advanced command, routine and offline sessions to satisfy the agreed pilot design.
- [ ] Measure correct logs, numeric errors, confidence bands, confirmations, end-to-end latency and sync failures using consented ground truth.
- [ ] Collect manual/voice usability and sharing/coach feedback; investigate incidents while respecting contribution opt-outs and retention.
- [ ] Include full-length locked-screen/background sessions on iOS and Android, capturing false activations, route changes, battery impact and interrupted-session recovery alongside numeric accuracy.

<a id="mvp-064"></a>

### MVP-064 — Triage pilot findings and accept the MVP

**Order:** 68 · **Parent:** [EP12](#ep12) · **State:** Draft · **Blocked by:** [MVP-063](#mvp-063)

Close the MVP with an evidence-based release decision.

**Acceptance criteria**

- [ ] Compare results with MVP-001, publish failures and limitations, and identify the root causes of incorrect logs or lost/duplicated events.
- [ ] Create and close release-blocking follow-up issues, rerun affected verification and repeat the pilot if acceptance evidence is insufficient.
- [ ] Record the go/no-go decision, accepted scope and operating procedures; keep later features in a separate post-MVP backlog.

## Original review checklist and publication status

- [x] Confirm React Native, iOS and Android, automatic listening from workout start, and screen-locked/background operation (confirmed by the user in this chat).
- [ ] Review remaining advanced-command, AI-coach and restricted-export scope, plus the native audio spike and release gates.
- [ ] Review hierarchy/dependencies and existing schema work; assign owners and numerical budgets without treating draft items as completed.
- [x] Published at the user’s request with phase milestones, labels and native relationships. Schema/contracts are in the repository README, not reference issues. See `github-publication.json` for the live issue-number mapping.

## References and platform constraints

- Supplied `message-14.txt`, superseded where this chat explicitly requires native delivery and continuous background/locked-screen listening.
- [Data model](data-model.md), [SQLite migration](../database/sqlite/001_initial.sql), [Postgres migration](../database/postgres/001_initial.sql), [event contract](../database/contracts/event-v1.schema.json), [voice metadata contract](../database/contracts/voice-metadata-v1.schema.json), [schema tests](../tests/test_schema.py).
- [Apple audio-session recording](https://developer.apple.com/documentation/avfaudio/avaudiosession/category-swift.struct/record): background recording requires appropriate audio configuration and can still be interrupted; capture permission does not establish recognizer reliability.
- [Android microphone foreground-service requirements](https://developer.android.com/develop/background-work/services/fgs/service-types): foreground-start/permission rules apply to continued microphone capture in background.
- [Android SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer): standard recognition is not intended for continuous use. Prove capture, segmentation and STT choices on actual target devices rather than assuming a React Native wrapper provides them.
