"""Build the checked-in mobile migration and shared exercise catalogue."""
import importlib
import json
import sys
from pathlib import Path

catalogue_import = importlib.import_module("import")
root = catalogue_import.ROOT
lock = json.loads(catalogue_import.DEFAULT_LOCK.read_text())
catalogue = catalogue_import.build_catalogue(
    catalogue_import.load_source(Path(sys.argv[1]), lock),
    lock,
    json.loads(catalogue_import.DEFAULT_SUPPLEMENT.read_text()),
)
aliases: dict[str, list[str]] = {}
for alias in catalogue["aliases"]:
    aliases.setdefault(alias["exercise_id"], []).append(alias["alias"])
rep_based_ids = {
    entry["exercise_id"] for entry in catalogue["exercise_measurements"] if entry["measurement_code"] == "reps"
}
exercises = [
    {"id": exercise["id"], "name": exercise["name"], "category": exercise["category"],
     "aliases": sorted(aliases.get(exercise["id"], [])),
     **({"repBased": False} if exercise["id"] not in rep_based_ids else {})}
    for exercise in catalogue["exercises"]
]
schema = (root / "database/sqlite/001_initial.sql").read_text()
target = root / "apps/mobile/src/data/clientAssets.json"
target.write_text(
    '{"migration":' + json.dumps(schema) + '}\n',
    encoding="utf-8",
)
target = root / "packages/domain/src/exercises.ts"
target.write_text(
    "import type { Exercise } from './voice.ts';\n\n"
    + "export const defaultExerciseCatalogue: readonly Exercise[] = [\n"
    + ",\n".join(json.dumps(exercise, ensure_ascii=False, separators=(",", ":")) for exercise in exercises)
    + "\n];\n",
    encoding="utf-8",
)
