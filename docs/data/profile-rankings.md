# Profile performance and ranking sources

## Local projections

`packages/domain/src/profile.ts` replays each workout stream independently using
the same event projection as logging. Corrections, undo, restores and archives
therefore affect history and totals without counting the event log as extra sets.
Routine streams never appear as workouts. Previous workouts include completed and
abandoned sessions; active sessions are separate. Completed-workout lifetime totals
include all completed sets; volume excludes flagged sets and missing measurements.

Muscle performance and ranks use sets performed in the last 90 days in completed
workouts only; finishing an old workout does not refresh its lifts. Undated sets
use the workout start date, and invalid or future performance dates are excluded.
Primary-muscle set counts exclude warmups and sets needing review. A multi-primary
exercise can contribute once to each primary group, so group totals must not be
summed to infer the number of workout sets. Volume is external kilograms × reps,
converted only for display. Cardio and unmapped exercises stay in workout history.

## Catalogue mapping

`scripts/catalogue/bundle_muscles.py <verified snapshot>` verifies the existing
Free Exercise DB checksum and count, derives the same stable UUIDs as the main
importer, and writes `packages/domain/src/exerciseMuscles.ts`. The source is the
Unlicense `primaryMuscles` field, not prose, photos or secondary-muscle
tags. The same script writes a separate primary/secondary mapping for the
[exercise diagrams](catalogue-license.md#exercise-illustrations-and-muscle-maps),
which does not affect ranking. The 15 Spotr supplement entries receive explicit curated mappings or
an empty list for non-strength activities. Unknown custom exercise IDs are not
guessed from their names. All 891 current catalogue IDs have an explicit entry.

The original catalogue importer continues excluding muscle fields from database
rows. This separate factual mapping does not change the accepted SQL schema.

## Standards, not a global leaderboard

`RankingSource` in `packages/domain/src/strengthStandards.ts` separates the rank
provider from profile projections. A future authenticated, consented aggregate
endpoint can replace it. No remote leaderboard or peer population is invented.

The initial source is **Strength Level's published bodyweight-ratio thresholds**,
inspected 5 December 2026. These are community-derived reference standards, not
peer-reviewed general-population norms. The app says so in its methodology screen.
There is no age adjustment. Percentiles are categorical floors (5, 20, 50, 80, 95),
not interpolated exact global percentiles. Below the first threshold is explicitly
labelled Below beginner / below the 5th percentile. A representative exercise is
a proxy for a muscle group, never a claim to isolate that muscle's strength.

Only these exact canonical barbell movements have reference thresholds:

| Group | Representative exercise | Published source |
| --- | --- | --- |
| Chest | Barbell Bench Press - Medium Grip | https://strengthlevel.com/strength-standards/bench-press/kg |
| Quads | Barbell Squat | https://strengthlevel.com/strength-standards/squat/kg |
| Back | Bent Over Barbell Row | https://strengthlevel.com/strength-standards/bent-over-row/kg |
| Shoulders | Standing Military Press | https://strengthlevel.com/strength-standards/shoulder-press/kg |
| Biceps | Barbell Curl | https://strengthlevel.com/strength-standards/barbell-curl/kg |
| Triceps | Lying Triceps Press | https://strengthlevel.com/strength-standards/lying-tricep-extension/kg |

No dumbbell, Smith, cable, assisted or custom movement is silently substituted.
Other groups stay Unranked while still showing training activity. A rank needs
locally saved bodyweight, an explicitly chosen male/female reference category and
an eligible completed working/failure set. One rep uses its actual load; 2–10 reps
use the Epley estimate, `weight × (1 + reps / 30)`. Higher rep counts are excluded.
The ratio uses current saved bodyweight rather than pretending historical
bodyweight was recorded. These estimates should not be used to prescribe a max
attempt. Loads include the bar.

## Local-only comparison details

`spotr.profile.v1` uses native SQLite key/value storage or browser local storage.
It does not enter workout events, the sync outbox, analytics or an external API.
No bodyweight, sex category or fake profile identity is prefilled. Clearing
comparison details removes the saved values and returns all ranks to Unranked.
