#!/usr/bin/env python3
"""Normalize the pinned exercise catalogue into Spotr's schema (MVP-008, issue #22).

Builds deterministic exercise, alias and measurement-default rows from a pinned
Free Exercise DB snapshot plus Spotr's curated supplement, then optionally applies
them to a migrated SQLite database. Safe to rerun: identical input produces
identical rows and a rerun changes nothing. Upstream removals are archived, never
hard-deleted, because logged history may reference them.

    python3 scripts/catalogue/import.py --source exercises.json --out catalogue.json
    python3 scripts/catalogue/import.py --source exercises.json --sqlite spotr.db

Only factual fields are imported (name, category, equipment, force); upstream
instructions and images are deliberately dropped (docs/data/catalogue-license.md).
Production catalogue storage and sync are built in MVP-023/028.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sqlite3
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_LOCK = ROOT / 'database' / 'catalogue' / 'free-exercise-db.source.json'
DEFAULT_SUPPLEMENT = ROOT / 'database' / 'catalogue' / 'spotr-supplement-v1.json'

# Never change: exercise, alias and source IDs are derived from this namespace.
NAMESPACE = uuid.UUID('c91a0b93-1d07-4b40-af94-6f9ca37aa815')

CATEGORY_MAP = {
    'strength': 'strength',
    'powerlifting': 'strength',
    'olympic weightlifting': 'strength',
    'strongman': 'strength',
    'cardio': 'cardio',
    'stretching': 'mobility',
    'plyometrics': 'other',
}
EQUIPMENT_MAP = {
    None: None,
    'body only': 'bodyweight',
    'barbell': 'barbell',
    'dumbbell': 'dumbbell',
    'cable': 'cable',
    'machine': 'machine',
    'kettlebells': 'kettlebell',
    'bands': 'band',
    'medicine ball': 'medicine_ball',
    'exercise ball': 'exercise_ball',
    'foam roll': 'foam_roller',
    'e-z curl bar': 'ez_bar',
    'other': 'other',
}
UNLOADED_EQUIPMENT = {None, 'bodyweight', 'band', 'foam_roller', 'exercise_ball'}
KNOWN_MEASUREMENTS = {
    'reps', 'weight', 'assistance', 'duration', 'distance', 'rpe', 'rir', 'rest',
    'heart_rate', 'speed', 'incline', 'cadence', 'power', 'energy', 'elevation',
}
SOURCE_KEY = re.compile(r'^[0-9A-Za-z_-]+$')


class CatalogueError(ValueError):
    """Input data violates the catalogue contract; nothing was imported."""


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def stable_id(*parts: str) -> str:
    return str(uuid.uuid5(NAMESPACE, ':'.join(parts)))


def normalize_alias(text: str) -> str:
    return re.sub(r'\s+', ' ', text.strip().lower())


LOADED_CARRY = re.compile(r'\b(walk|carry|drag|drags|yoke|rickshaw)\b', re.I)


def default_measurements(name: str, category: str, equipment: str | None, force: str | None,
                         source_category: str | None = None) -> list[str]:
    if category == 'cardio':
        return ['duration', 'distance']
    if category == 'mobility':
        return ['duration']
    if 'assisted' in name.lower():
        return ['assistance', 'reps']
    if source_category == 'strongman' and LOADED_CARRY.search(name):
        return ['weight', 'distance']
    loaded = equipment not in UNLOADED_EQUIPMENT
    if source_category == 'plyometrics' and equipment == 'other':
        loaded = False  # boxes, hurdles and cones are not external load
    if force == 'static':
        return ['weight', 'duration'] if loaded else ['duration']
    return ['weight', 'reps'] if loaded else ['reps']


def _check_measurements(codes: list[str], where: str) -> list[str]:
    if not codes or len(set(codes)) != len(codes) or not set(codes) <= KNOWN_MEASUREMENTS:
        raise CatalogueError(f'{where}: invalid measurement list {codes!r}')
    return codes


def build_catalogue(records: list[dict], lock: dict, supplement: dict, *, partial: bool = False) -> dict:
    """Return sorted, deterministic rows. ``partial`` allows a fixture subset of the source."""
    upstream = {'name': lock['name'], 'source_url': lock['source_url'], 'version': lock['version'],
                'license_name': lock['license_name'], 'license_url': lock['license_url']}
    curated = supplement['source']
    sources = []
    for meta in (upstream, curated):
        sources.append({**meta, 'id': stable_id('source', meta['source_url'], meta['version'])})
    up_src, sup_src = sources

    exercises: dict[str, dict] = {}
    measurements: list[dict] = []
    overrides = supplement.get('measurement_overrides', {})
    seen_keys: set[str] = set()
    for rec in records:
        key = rec.get('id')
        if not isinstance(key, str) or not SOURCE_KEY.match(key):
            raise CatalogueError(f'invalid source key {key!r}')
        if key in seen_keys:
            raise CatalogueError(f'duplicate source key {key}')
        seen_keys.add(key)
        name = (rec.get('name') or '').strip()
        if not name:
            raise CatalogueError(f'{key}: empty name')
        if rec.get('category') not in CATEGORY_MAP:
            raise CatalogueError(f'{key}: unknown category {rec.get("category")!r}')
        if rec.get('equipment') not in EQUIPMENT_MAP:
            raise CatalogueError(f'{key}: unknown equipment {rec.get("equipment")!r}')
        category = CATEGORY_MAP[rec['category']]
        equipment = EQUIPMENT_MAP[rec['equipment']]
        ex_id = stable_id('exercise', upstream['name'], key)
        exercises[key] = {
            'id': ex_id, 'source_id': up_src['id'], 'source_key': key, 'name': name,
            'category': category, 'equipment': [equipment] if equipment else [],
        }
        codes = overrides.get(key) or default_measurements(name, category, equipment, rec.get('force'),
                                                           rec['category'])
        for pos, code in enumerate(_check_measurements(codes, key)):
            measurements.append({'exercise_id': ex_id, 'measurement_code': code, 'position': pos})

    missing = sorted(set(overrides) - seen_keys)
    if missing and not partial:
        raise CatalogueError(f'measurement overrides for unknown source keys: {missing}')

    alias_targets: dict[str, list[str]] = {}
    for key, names in supplement.get('aliases', {}).items():
        if key not in exercises:
            if partial:
                continue
            raise CatalogueError(f'alias target {key} not in source')
        alias_targets[exercises[key]['id']] = names

    for item in supplement['exercises']:
        key = f"spotr:{item['key']}"
        if key[6:] != item['key'] or not SOURCE_KEY.match(item['key']):
            raise CatalogueError(f'invalid supplement key {item["key"]!r}')
        if key in exercises:
            raise CatalogueError(f'duplicate supplement key {key}')
        if item['category'] not in {'strength', 'cardio', 'mobility', 'other'}:
            raise CatalogueError(f'{key}: invalid category')
        ex_id = stable_id('exercise', curated['name'], item['key'])
        exercises[key] = {
            'id': ex_id, 'source_id': sup_src['id'], 'source_key': item['key'], 'name': item['name'].strip(),
            'category': item['category'], 'equipment': sorted(item.get('equipment', [])),
        }
        for pos, code in enumerate(_check_measurements(item['measurements'], key)):
            measurements.append({'exercise_id': ex_id, 'measurement_code': code, 'position': pos})
        alias_targets[ex_id] = item.get('aliases', [])

    aliases = []
    owner_of: dict[str, str] = {}
    for ex_id, names in alias_targets.items():
        for raw in names:
            alias = normalize_alias(raw)
            if not alias:
                raise CatalogueError(f'empty alias for {ex_id}')
            if alias in owner_of and owner_of[alias] != ex_id:
                raise CatalogueError(f'alias {alias!r} maps to two exercises')
            if alias in owner_of:
                continue
            owner_of[alias] = ex_id
            aliases.append({'id': stable_id('alias', ex_id, 'en', alias), 'exercise_id': ex_id,
                            'locale': 'en', 'alias': alias})

    return {
        'sources': sorted(sources, key=lambda s: s['id']),
        'exercises': sorted(exercises.values(), key=lambda e: e['id']),
        'aliases': sorted(aliases, key=lambda a: a['id']),
        'exercise_measurements': sorted(measurements, key=lambda m: (m['exercise_id'], m['position'])),
    }


def load_source(path: Path, lock: dict, *, verify: bool = True) -> list[dict]:
    if verify:
        digest = sha256_file(path)
        if digest != lock['sha256']:
            raise CatalogueError(f'{path} sha256 {digest} does not match pinned {lock["sha256"]}')
    records = json.loads(path.read_text())
    if not isinstance(records, list):
        raise CatalogueError('source must be a JSON array')
    if verify and len(records) != lock['record_count']:
        raise CatalogueError(f'expected {lock["record_count"]} records, found {len(records)}')
    return records


def apply_sqlite(conn: sqlite3.Connection, catalogue: dict) -> dict[str, int]:
    """Upsert the catalogue in one transaction; return counts of changed rows."""
    stats = {'inserted': 0, 'updated': 0, 'archived': 0, 'aliases_removed': 0}
    conn.execute('PRAGMA foreign_keys = ON')
    codes = dict(conn.execute('SELECT code, id FROM measurement_definitions WHERE owner_id IS NULL'))
    unknown = {m['measurement_code'] for m in catalogue['exercise_measurements']} - set(codes)
    if unknown:
        raise CatalogueError(f'measurement codes missing from database: {sorted(unknown)}')
    with conn:
        for s in catalogue['sources']:
            conn.execute(
                'INSERT INTO exercise_sources(id, name, source_url, license_name, license_url, version) '
                'VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
                (s['id'], s['name'], s['source_url'], s['license_name'], s['license_url'], s['version']))
        ids = [e['id'] for e in catalogue['exercises']]
        existing = {row[0] for row in conn.execute(
            f'SELECT id FROM exercises WHERE id IN ({",".join("?" * len(ids))})', ids)}
        for e in catalogue['exercises']:
            before = conn.total_changes
            conn.execute(
                'INSERT INTO exercises(id, owner_id, source_id, source_key, name, category, equipment) '
                'VALUES (?, NULL, ?, ?, ?, ?, ?) '
                'ON CONFLICT(id) DO UPDATE SET source_id = excluded.source_id, name = excluded.name, '
                'category = excluded.category, equipment = excluded.equipment, instructions = NULL, '
                'archived_at = NULL, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') '
                'WHERE exercises.source_id IS NOT excluded.source_id OR exercises.name IS NOT excluded.name '
                'OR exercises.category IS NOT excluded.category OR exercises.equipment IS NOT excluded.equipment '
                'OR exercises.instructions IS NOT NULL OR exercises.archived_at IS NOT NULL',
                (e['id'], e['source_id'], e['source_key'], e['name'], e['category'],
                 json.dumps(e['equipment'], separators=(',', ':'))))
            if conn.total_changes > before:
                stats['updated' if e['id'] in existing else 'inserted'] += 1

        source_names = [s['name'] for s in catalogue['sources']]
        cur = conn.execute(
            'UPDATE exercises SET archived_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\'), '
            'updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') '
            f'WHERE owner_id IS NULL AND archived_at IS NULL AND id NOT IN ({",".join("?" * len(ids))}) '
            f'AND source_id IN (SELECT id FROM exercise_sources WHERE name IN ({",".join("?" * len(source_names))}))',
            ids + source_names)
        stats['archived'] = cur.rowcount

        wanted = {a['id'] for a in catalogue['aliases']}
        stale = [row[0] for row in conn.execute(
            f'SELECT id FROM exercise_aliases WHERE owner_id IS NULL AND exercise_id IN ({",".join("?" * len(ids))})', ids)
            if row[0] not in wanted]
        for alias_id in stale:
            conn.execute('DELETE FROM exercise_aliases WHERE id = ?', (alias_id,))
        stats['aliases_removed'] = len(stale)
        for a in catalogue['aliases']:
            before = conn.total_changes
            conn.execute('INSERT INTO exercise_aliases(id, exercise_id, owner_id, locale, alias) '
                         'VALUES (?, ?, NULL, ?, ?) ON CONFLICT(id) DO NOTHING',
                         (a['id'], a['exercise_id'], a['locale'], a['alias']))
            stats['inserted'] += conn.total_changes - before

        wanted_m = {(m['exercise_id'], codes[m['measurement_code']]): m['position']
                    for m in catalogue['exercise_measurements']}
        current = {(r[0], r[1]): r[2] for r in conn.execute(
            f'SELECT exercise_id, measurement_id, position FROM exercise_measurements '
            f'WHERE exercise_id IN ({",".join("?" * len(ids))})', ids)}
        for pair in current.keys() - wanted_m.keys():
            conn.execute('DELETE FROM exercise_measurements WHERE exercise_id = ? AND measurement_id = ?', pair)
            stats['updated'] += 1
        for pair, pos in wanted_m.items():
            if pair not in current:
                conn.execute('INSERT INTO exercise_measurements(exercise_id, measurement_id, position) '
                             'VALUES (?, ?, ?)', (*pair, pos))
                stats['inserted'] += 1
            elif current[pair] != pos:
                conn.execute('UPDATE exercise_measurements SET position = ? '
                             'WHERE exercise_id = ? AND measurement_id = ?', (pos, *pair))
                stats['updated'] += 1
    return stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--source', type=Path, required=True, help='downloaded dist/exercises.json')
    parser.add_argument('--lock', type=Path, default=DEFAULT_LOCK)
    parser.add_argument('--supplement', type=Path, default=DEFAULT_SUPPLEMENT)
    parser.add_argument('--out', type=Path, help='write normalized catalogue JSON')
    parser.add_argument('--sqlite', type=Path, help='apply to a migrated SQLite database')
    args = parser.parse_args(argv)
    try:
        lock = json.loads(args.lock.read_text())
        catalogue = build_catalogue(load_source(args.source, lock), lock, json.loads(args.supplement.read_text()))
        if args.out:
            args.out.write_text(json.dumps(catalogue, indent=1, sort_keys=True) + '\n')
        if args.sqlite:
            conn = sqlite3.connect(args.sqlite)
            try:
                print(json.dumps(apply_sqlite(conn, catalogue)))
            finally:
                conn.close()
    except CatalogueError as exc:
        print(f'catalogue import failed: {exc}', file=sys.stderr)
        return 1
    counts = {k: len(v) for k, v in catalogue.items()}
    print(json.dumps(counts), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
