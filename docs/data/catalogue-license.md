# Exercise catalogue: source, licence and coverage

Owner issue: [#22 MVP-008](https://github.com/AvalancheTech/spotr/issues/22). Reviewed 24 November 2026.
Production catalogue storage, caching and sync are built in
[#36 MVP-023](https://github.com/AvalancheTech/spotr/issues/36) and
[#43 MVP-028](https://github.com/AvalancheTech/spotr/issues/43). This task chooses the dataset and
provides a deterministic importer.

## Selected sources

| | Free Exercise DB | Spotr curated supplement |
| --- | --- | --- |
| Source | [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) | [`database/catalogue/spotr-supplement-v1.json`](../../database/catalogue/spotr-supplement-v1.json) |
| Version | Commit `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5` (27 Sep 2026), `dist/exercises.json` | `1` |
| Integrity | SHA-256 `5bb747e3…d40bf`, 876 records ([lock file](../../database/catalogue/free-exercise-db.source.json)) | In repository |
| Licence | [Unlicense](https://unlicense.org/) for the catalogue data. Photos are not used. | Spotr project data, written by the team |
| Attribution required | No for the catalogue data. We credit it voluntarily (below) | — |
| Redistribution obligations | None for the catalogue data. No share-alike, no notice requirement | — |
| Stable source key | Upstream `id` (e.g. `Barbell_Bench_Press_-_Medium_Grip`) stored as `exercises.source_key` | `key` (e.g. `running_outdoor`) |

Voluntary credit shown on the app's About screen: *"Exercise list includes data from Free Exercise DB
(public domain), github.com/yuhonas/free-exercise-db."*

### Alternatives considered

| Dataset | Why not |
| --- | --- |
| [wger](https://github.com/wger-project/wger) | Its image metadata documents reuse rights, but there are relatively few matching illustrations. It is no longer used for thumbnails. |
| [wrkout/exercises.json](https://github.com/wrkout/exercises.json) | Upstream of Free Exercise DB with the same photo provenance concern. Its public repository has 873 exercise folders with images, only 846 of which use identical keys in our catalogue. Its advertised larger 2,500+ catalogue is a separate commercial offering |
| [ExerciseDB](https://github.com/ExerciseDB/exercisedb-api) | Advertises 11,000+ exercises, but the API code's licence does not establish reuse rights for the media, and we did not find a pinned open media dataset mapping to the existing catalogue |
| Fully hand-curated list | No licence risk, but much smaller coverage. We kept curation as a supplement |

## What we import, and what we don't

Imported: `id`, `name`, `category`, `equipment` and `force` (`force` only feeds the measurement defaults).

**Excluded from the database importer: `instructions`, `images`**, muscles, level and mechanic.
The importer never writes `exercises.instructions` and clears it if it finds one set. A test
enforces this. The mobile client generates thumbnail references separately.

The profile separately bundles factual primary-muscle tags through
`scripts/catalogue/bundle_muscles.py`, using the same pinned source and UUIDs.
No Free Exercise DB prose or photos are bundled; see [profile rankings](profile-rankings.md).

## Exercise illustrations and muscle maps

Spotr does not display the Free Exercise DB photos. The repository's Unlicense
is not proof of rights to each photo:
[wrkout's contributing guide](https://github.com/wrkout/exercises.json/blob/master/CONTRIBUTING.md#exercise-images)
says the photos were scraped from the internet, that the project does not own
the copyright, and advises against commercial use.

**84 of 891** exercises have remotely hosted open-licence line drawings:

| Priority | Artwork and attribution | Exercises |
| --- | --- | ---: |
| 1 | [Workout Guide](https://github.com/bryllim/workout-guide/blob/aac599224bb9780305239607ef98540b7e0ce389/ATTRIBUTION.md) by Bryl Lim, including poses adapted from Everkinetic | 48 |
| 2 | [Open Exercise Art](https://github.com/AlexMollard/Open-Exercise-Art/blob/0f11ea4680746970e58b83448cdcdb64e4fc2793/ATTRIBUTION.md) by Alex Mollard; reviewed AI-generated line drawings referencing Everkinetic and Workout Guide | 23 |
| 3 | [Everkinetic](https://github.com/everkinetic/data/tree/446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6) by Greg Priday | 13 |

All three license the **artwork** under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Tap an illustration to see its poses, creators, original sources, recorded
adaptations, and licence. Spotr displays the source files unmodified. If we
distribute adaptations, we must indicate changes and license the adapted artwork
under CC BY-SA 4.0 (or a compatible licence).

Review the movement and equipment in the actual poses before adding any pairing to
`database/catalogue/exercise-illustrations.json`. Run `python3 tools/bundle_exercise_images.py`
to regenerate pinned URLs and credits. No fuzzy or alias-based image substitution
runs in the app. The client requests disk caching using Expo Image.

### Spotr-generated illustrations

Spotr-generated art is used only for catalogue IDs without verified open artwork.
The image credits identify it as **Spotr (AI-generated)** and link to its source
file. Don't copy or closely recreate third-party artwork. Use the placard style
as a visual direction (clean black linework on white, no labels or logos). If a
result adapts a third-party work, don't publish it through this pipeline: verify
that work's terms and record the appropriate attribution and licence separately.

To prepare and publish a batch from the repo root:

1. Download the checksum-pinned Free Exercise DB JSON in
   `database/catalogue/free-exercise-db.source.json`. Run
   `python3 tools/prepare_generated_exercise_art.py <exercises.json> <manifest.json>`
   to produce instruction-based prompt drafts for uncovered movements.
2. Generate `<slug>.png` for each selected prompt. Check the prompt and actual
   drawing against the exact movement, grip, equipment, and setup before approval.
   Keep a JSON array of **all** approved slugs for the release (`reviewed.json`).
3. In a Python environment with Pillow and WebP support, run
   `python3 -m tools.bundle_generated_exercise_art <manifest.json> <reviewed.json> convert <png-dir> database/catalogue/generated-art`.
   This writes only approved 512px-or-smaller grayscale WebPs. Publish those
   assets to the public Spotr repository, keeping the asset commit reachable.
4. Run `python3 -m tools.bundle_generated_exercise_art <manifest.json> <reviewed.json> index <full-asset-commit-sha>`.
   Commit the resulting `packages/domain/src/generatedExerciseArt.ts` in the app
   change. The tool checks that each approved path exists at the specified commit.
   The app uses pinned public raw URLs and caches on demand (no bundled media).

Every picker and workout row has an offline front/back diagram from
[react-native-body-highlighter](https://github.com/HichamELBSI/react-native-body-highlighter/blob/main/LICENSE)
(MIT, © 2022 ELABBASSI Hicham). The map lights primary muscles in lime and
secondary muscles in teal. Diagram tags use the pinned upstream primary/secondary
fields and curated supplement mappings, collapsed to the nearest supported
regions. The 10 untagged entries and custom exercises use a neutral diagram.
When there is no matching illustration or the remote image fails, the map remains
available. Search, creation, and logging do not require a connection.

## Normalisation rules

Implemented in [`scripts/catalogue/import.py`](../../scripts/catalogue/import.py).

- **IDs:** UUIDv5 from a fixed namespace with `exercise:<source name>:<source key>`. The same exercise
  keeps the same UUID across dataset versions, so logged history and aliases stay valid. Sources and
  aliases are derived the same way.
- **Category:** strength, powerlifting, olympic weightlifting and strongman map to `strength`; cardio
  maps to `cardio`; stretching to `mobility`; plyometrics to `other`. An unknown category fails the import.
- **Equipment:** upstream values map to a token array (`body only` → `bodyweight`,
  `kettlebells` → `kettlebell`, `e-z curl bar` → `ez_bar`, …). Null maps to `[]`. Unknown values fail the import.
- **Measurement defaults:** these are the fields the logging UI offers first. Users can still record any
  accessible measurement.

  | Rule (first match wins) | Defaults |
  | --- | --- |
  | Explicit override in the supplement (treadmill, rower, farmer's walk, …) | As listed |
  | Cardio | duration, distance |
  | Mobility | duration |
  | Name contains "assisted" | assistance, reps |
  | Strongman walk, carry, drag, yoke or rickshaw | weight, distance |
  | Static hold | duration (with weight first if the equipment is loaded) |
  | Unloaded equipment (bodyweight, band, ball, foam roller, or plyometric "other") | reps |
  | Everything else | weight, reps |

  `heart_rate` is never a default. Per the [privacy inventory](../privacy/data-inventory.md), the MVP
  collects no physiological measurements.
- **Aliases:** curated English aliases only. They are lower-cased with whitespace collapsed. Each alias
  must map to exactly one exercise, otherwise the import fails. `"air bike"` is deliberately unassigned:
  upstream "Air Bike" is a bicycle crunch, and the fan bike is a separate supplement entry. Plurals and
  fuzzy matching belong to the grammar ([#25](https://github.com/AvalancheTech/spotr/issues/25)), not the catalogue.

## Rerun and upgrade behaviour

- Running the importer on the same inputs produces byte-identical JSON. Applying it twice to SQLite
  changes 0 rows on the second run.
- An upstream exercise that disappears is **archived** (`archived_at`), never deleted, because history may
  reference it. If it comes back, it is unarchived. Users' custom exercises are never touched.
- Upgrading the dataset: change `version`, `download_url`, `sha256` and `record_count` in the lock file,
  rerun, review the diff of the normalised output, and fix any alias or override targets the import
  reports as missing. The full import requires every alias and override to resolve; only fixture mode
  relaxes this.

```sh
curl -fsSL -o /tmp/exercises.json "$(python3 -c 'import json;print(json.load(open("database/catalogue/free-exercise-db.source.json"))["download_url"])')"
python3 scripts/catalogue/import.py --source /tmp/exercises.json --out /tmp/catalogue.json
sqlite3 /tmp/spotr.db < database/sqlite/001_initial.sql
python3 scripts/catalogue/import.py --source /tmp/exercises.json --sqlite /tmp/spotr.db
```

## Coverage (pinned version + supplement v1)

Totals: **891 exercises** (876 upstream + 15 curated), 155 aliases, 1,514 measurement defaults.

| Area | Count | Assessment |
| --- | --- | --- |
| Strength (barbell, dumbbell, cable, machine, kettlebell) | 683 (678 upstream + 5 curated) | Good. All common compound and isolation lifts are present |
| Bodyweight | 114 | Good: push-ups, pull-ups, chin-ups, dips, planks, lunges |
| Assisted (`assistance` measurement) | 3 | **Thin upstream.** Only band-assisted pull-up; we added machine-assisted pull-up and dip |
| Loaded carries and sleds (weight + distance) | 9 | Adequate |
| Cardio | 22 (14 upstream + 8 curated) | **Upstream gap.** It had treadmill, bike, rower, elliptical, stair machines, rope and trail only. We added outdoor run, walk and cycle, hiking, pool swimming, ski erg, fan bike and stair climbing |
| Mobility / stretching | 123 | Good for the MVP. Duration only |
| Plyometrics / conditioning | 63 | Adequate. We added burpees and jumping jacks |

### Known gaps for a later supplement

- Variants recorded only as names, e.g. pause or tempo bench and belt squat. Users can add a custom exercise.
- Swimming strokes, open-water swimming, and sports or classes (football, HIIT class, yoga flow).
- Brand-specific machines. We use generic names and keep brands as aliases only.
- Non-English aliases. The MVP is English-only ([acceptance](../product/mvp-acceptance.md)).
- Duplicate-looking upstream variants (e.g. `Barbell Squat` and `Barbell Full Squat`) are kept. The grammar
  and confirmation flow resolve them through aliases, and only the canonical variant gets the short alias.

## Verification

`python3 -m unittest tests.test_catalogue_import -v` runs 15 tests on a 15-record stripped
[fixture](../../tests/fixtures/catalogue/free-exercise-db-sample.json) covering every rule above. The tests check:

- determinism and that only factual fields are imported
- every rejection case (duplicate key, bad category or equipment, unsafe key, empty name, alias collision, unknown measurement, checksum or count mismatch)
- idempotent SQLite application, archive and restore, untouched user exercises, and in-place updates of measurement defaults

The full pinned dataset was also imported into a fresh SQLite database twice on 24 November 2026. The
first run inserted 2,583 rows, the second changed 0 rows, and `PRAGMA foreign_key_check` was clean.
Postgres application is not implemented here; it belongs to #36/#43.
