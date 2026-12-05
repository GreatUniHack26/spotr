"""Build the checked-in client asset from the accepted schema and pinned catalogue."""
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
exercises = [
    {"id": exercise["id"], "name": exercise["name"], "category": exercise["category"],
     "aliases": sorted(aliases.get(exercise["id"], []))}
    for exercise in catalogue["exercises"]
]
schema = (root / "database/sqlite/001_initial.sql").read_text()
target = root / "apps/mobile/src/data/clientAssets.json"
target.write_text(
    '{"migration":' + json.dumps(schema) + ',"exercises":[\n'
    + ",\n".join(json.dumps(exercise, ensure_ascii=False, separators=(",", ":")) for exercise in exercises)
    + "\n]}\n",
    encoding="utf-8",
)
