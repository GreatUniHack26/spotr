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
| Licence | [Unlicense](https://unlicense.org/) (public-domain dedication) | Spotr project data, written by the team |
| Attribution required | No. We credit it voluntarily (below) | — |
| Redistribution obligations | None. No share-alike, no notice requirement | — |
| Stable source key | Upstream `id` (e.g. `Barbell_Bench_Press_-_Medium_Grip`) stored as `exercises.source_key` | `key` (e.g. `running_outdoor`) |

Voluntary credit shown on the app's About screen: *"Exercise list includes data from Free Exercise DB
(public domain), github.com/yuhonas/free-exercise-db."*

### Alternatives considered

| Dataset | Why not |
| --- | --- |
| [wger](https://github.com/wger-project/wger) | Exercise data is CC-BY-SA with a licence on each entry. We would owe per-exercise attribution, and share-alike would apply to the derived catalogue we ship |
| ExerciseDB-style APIs and datasets | Licences differ between code and media, or the data is commercial or API-only. A hosted API also doesn't fit an offline-first catalogue |
| Fully hand-curated list | No licence risk, but much smaller coverage. We kept curation as a supplement |

## What we import, and what we don't

Imported: `id`, `name`, `category`, `equipment` and `force` (`force` only feeds the measurement defaults).

**Excluded: `instructions`, `images`**, muscles, level and mechanic. The Unlicense covers the repository,
but Free Exercise DB says it was restructured from [wrkout/exercises.json](https://github.com/wrkout/exercises.json),
and neither project documents where the original instruction text and photos came from. Exercise names
and categories are factual, so they carry low risk. Prose and photographs carry more. If we want
instructions or media later, we write or commission our own. The importer never writes
`exercises.instructions` and clears it if it finds one set. A test enforces this.

The profile separately bundles factual primary-muscle tags through
`scripts/catalogue/bundle_muscles.py`, using the same pinned source and UUIDs.
No Free Exercise DB prose or images are included; see [profile rankings](profile-rankings.md).

## Exercise thumbnails

Spotr uses remotely hosted [wger exercise images](https://wger.de/) for matched
exercises. Run `python3 tools/bundle_exercise_images.py` to refresh the
image metadata keyed by existing Spotr exercise IDs. The generator uses English
names and aliases, skips ambiguous matches, and accepts only imagery with a
named author and a CC BY, CC BY-SA, or CC0 license. It does not import wger
exercise descriptions or photos into the bundle. Image credits, the source
link, and the applicable license are available by tapping a thumbnail.
Unmatched exercises and images unavailable offline show a placeholder; exercise
search, creation, and logging do not require a connection.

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
