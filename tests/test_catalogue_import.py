"""Catalogue importer checks (MVP-008). Run: python -m unittest discover -s tests -v."""
import copy
import hashlib
import importlib.util
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / 'tests' / 'fixtures' / 'catalogue' / 'free-exercise-db-sample.json'
LOCK = json.loads((ROOT / 'database' / 'catalogue' / 'free-exercise-db.source.json').read_text())
SUPPLEMENT = json.loads((ROOT / 'database' / 'catalogue' / 'spotr-supplement-v1.json').read_text())

_spec = importlib.util.spec_from_file_location('catalogue_import', ROOT / 'scripts' / 'catalogue' / 'import.py')
imp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(imp)


def records():
    return json.loads(FIXTURE.read_text())


def build(recs=None, supplement=None):
    return imp.build_catalogue(records() if recs is None else recs, LOCK,
                               SUPPLEMENT if supplement is None else supplement, partial=True)


def migrated_db():
    conn = sqlite3.connect(':memory:')
    conn.execute('PRAGMA foreign_keys = ON')
    conn.executescript((ROOT / 'database' / 'sqlite' / '001_initial.sql').read_text())
    return conn


def codes_for(catalogue, source_key):
    ex = next(e for e in catalogue['exercises'] if e['source_key'] == source_key)
    rows = [m for m in catalogue['exercise_measurements'] if m['exercise_id'] == ex['id']]
    return [m['measurement_code'] for m in sorted(rows, key=lambda m: m['position'])]


class BuildTest(unittest.TestCase):
    def test_deterministic_and_stable_ids(self):
        first, second = build(), build(list(reversed(records())))
        self.assertEqual(first, second)
        bench = next(e for e in first['exercises'] if e['source_key'] == 'Barbell_Bench_Press_-_Medium_Grip')
        self.assertEqual(bench['id'], imp.stable_id('exercise', 'Free Exercise DB', 'Barbell_Bench_Press_-_Medium_Grip'))

    def test_only_factual_fields_imported(self):
        recs = records()
        recs[0]['instructions'] = ['copied text must never be imported']
        for e in build(recs)['exercises']:
            self.assertEqual(set(e), {'id', 'source_id', 'source_key', 'name', 'category', 'equipment'})

    def test_category_and_equipment_mapping(self):
        by_key = {e['source_key']: e for e in build()['exercises']}
        self.assertEqual(by_key['Clean']['category'], 'strength')
        self.assertEqual(by_key['Adductor']['category'], 'mobility')
        self.assertEqual(by_key['Box_Jump_Multiple_Response']['category'], 'other')
        self.assertEqual(by_key['Pullups']['equipment'], ['bodyweight'])
        self.assertEqual(by_key['Trail_Running_Walking']['equipment'], [])

    def test_measurement_defaults(self):
        c = build()
        expected = {
            'Barbell_Bench_Press_-_Medium_Grip': ['weight', 'reps'],
            'Pullups': ['reps'],
            'Band_Assisted_Pull-Up': ['assistance', 'reps'],
            'Plank': ['duration'],
            'Farmers_Walk': ['weight', 'distance'],
            'Yoke_Walk': ['weight', 'distance'],
            'Running_Treadmill': ['duration', 'distance', 'speed', 'incline'],
            'Trail_Running_Walking': ['duration', 'distance'],
            'Box_Jump_Multiple_Response': ['reps'],
            'Adductor': ['duration'],
            'running_outdoor': ['duration', 'distance', 'elevation'],
            'assisted_pull_up_machine': ['assistance', 'reps'],
        }
        for key, codes in expected.items():
            self.assertEqual(codes_for(c, key), codes, key)

    def test_rickshaw_deadlift_is_not_a_carry(self):
        self.assertEqual(imp.default_measurements('Rickshaw Deadlift', 'strength', 'other', 'pull', 'strongman'),
                         ['weight', 'reps'])
        self.assertEqual(imp.default_measurements('Rickshaw Carry', 'strength', 'other', None, 'strongman'),
                         ['weight', 'distance'])

    def test_aliases_normalized_unique_and_no_air_bike_ambiguity(self):
        aliases = {a['alias']: a['exercise_id'] for a in build()['aliases']}
        self.assertEqual(len(aliases), len(build()['aliases']))
        self.assertIn('bench', aliases)
        self.assertNotIn('air bike', aliases)
        self.assertTrue(all(a == a.strip().lower() for a in aliases))

    def test_rejects_bad_input(self):
        cases = []
        dup = records() + [records()[0]]
        cases.append(dup)
        bad_cat = records(); bad_cat[0]['category'] = 'yoga'; cases.append(bad_cat)
        bad_eq = records(); bad_eq[0]['equipment'] = 'trampoline'; cases.append(bad_eq)
        bad_key = records(); bad_key[0]['id'] = '../etc'; cases.append(bad_key)
        empty = records(); empty[0]['name'] = ' '; cases.append(empty)
        for recs in cases:
            with self.assertRaises(imp.CatalogueError):
                build(recs)

    def test_rejects_alias_collision_and_unknown_measurement(self):
        sup = copy.deepcopy(SUPPLEMENT)
        sup['aliases']['Pullups'] = ['bench']
        with self.assertRaises(imp.CatalogueError):
            build(supplement=sup)
        sup = copy.deepcopy(SUPPLEMENT)
        sup['exercises'][0]['measurements'] = ['distance', 'pace']
        with self.assertRaises(imp.CatalogueError):
            build(supplement=sup)

    def test_full_mode_requires_every_alias_target(self):
        with self.assertRaises(imp.CatalogueError):
            imp.build_catalogue(records(), LOCK, SUPPLEMENT, partial=False)

    def test_source_checksum_and_count_enforced(self):
        with self.assertRaises(imp.CatalogueError):
            imp.load_source(FIXTURE, LOCK)
        lock = dict(LOCK, sha256=hashlib.sha256(FIXTURE.read_bytes()).hexdigest(), record_count=15)
        self.assertEqual(len(imp.load_source(FIXTURE, lock)), 15)

    def test_lock_pins_exact_upstream(self):
        self.assertRegex(LOCK['version'], r'^[0-9a-f]{40}$')
        self.assertIn(LOCK['version'], LOCK['download_url'])
        self.assertEqual(LOCK['license_name'], 'Unlicense')
        self.assertNotIn('instructions', LOCK['imported_fields'])
        self.assertNotIn('images', LOCK['imported_fields'])


class SQLiteApplyTest(unittest.TestCase):
    def test_apply_is_idempotent_and_valid(self):
        conn, c = migrated_db(), build()
        first = imp.apply_sqlite(conn, c)
        self.assertGreater(first['inserted'], 0)
        self.assertEqual(imp.apply_sqlite(conn, c), {'inserted': 0, 'updated': 0, 'archived': 0, 'aliases_removed': 0})
        self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(conn.execute('SELECT count(*) FROM exercises WHERE owner_id IS NULL').fetchone()[0],
                         len(c['exercises']))
        self.assertEqual(conn.execute('SELECT count(*) FROM exercises WHERE instructions IS NOT NULL').fetchone()[0], 0)

    def test_upstream_removal_archives_and_return_restores(self):
        conn = migrated_db()
        imp.apply_sqlite(conn, build())
        shorter = [r for r in records() if r['id'] != 'Pullups']
        stats = imp.apply_sqlite(conn, build(shorter))
        self.assertEqual(stats['archived'], 1)
        pullups = imp.stable_id('exercise', 'Free Exercise DB', 'Pullups')
        row = conn.execute('SELECT archived_at FROM exercises WHERE id = ?', (pullups,)).fetchone()
        self.assertIsNotNone(row[0])
        self.assertEqual(imp.apply_sqlite(conn, build())['updated'], 1)
        self.assertIsNone(conn.execute('SELECT archived_at FROM exercises WHERE id = ?', (pullups,)).fetchone()[0])

    def test_user_custom_exercises_untouched(self):
        conn = migrated_db()
        conn.execute("INSERT INTO users(id, display_name) VALUES ('10000000-0000-4000-8000-000000000001', 'A')")
        conn.execute("INSERT INTO exercises(id, owner_id, name, category) VALUES "
                     "('10000000-0000-4000-8000-0000000000aa', '10000000-0000-4000-8000-000000000001', 'My Lift', 'strength')")
        imp.apply_sqlite(conn, build())
        imp.apply_sqlite(conn, build(records()[:3]))
        row = conn.execute("SELECT archived_at FROM exercises WHERE name = 'My Lift'").fetchone()
        self.assertIsNone(row[0])

    def test_changed_measurement_defaults_update_in_place(self):
        conn, sup = migrated_db(), copy.deepcopy(SUPPLEMENT)
        imp.apply_sqlite(conn, build())
        sup['measurement_overrides']['Plank'] = ['weight', 'duration']
        stats = imp.apply_sqlite(conn, build(supplement=sup))
        self.assertEqual((stats['inserted'], stats['updated']), (1, 1))

    def test_unknown_measurement_code_in_database_rejected(self):
        conn = migrated_db()
        conn.execute("DELETE FROM measurement_definitions WHERE code = 'elevation'")
        with self.assertRaises(imp.CatalogueError):
            imp.apply_sqlite(conn, build())


if __name__ == '__main__':
    unittest.main()
