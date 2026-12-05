import json
import unittest

from tools.bundle_exercise_images import DOMAIN, LICENSE, ROOT, SOURCES, reviewed_images


class ExerciseImageTests(unittest.TestCase):
    catalogue = [
        {"id": "bench", "name": "Barbell Bench Press", "aliases": ["bench press"]},
        {"id": "smith", "name": "Smith Machine Bench Press", "aliases": []},
    ]
    upstream = {"name": "Everkinetic", "url": "https://example.com/source", "changes": "Traced",
                "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"}
    manifests = {
        "Workout Guide": {"bench": {"frames": [
            {"path": "assets/bench/frame-1.svg", "attribution": {"creator": "Bryl Lim", "source": upstream}},
            {"path": "assets/bench/frame-3.svg", "attribution": {"creator": "Bryl Lim"}},
        ]}},
        "Open Exercise Art": {"bench": {"png": {"file": "png/bench.png"}}},
        "Everkinetic": {"042": {"png": ["png/042-relaxation.png", "png/042-tension.png"]}},
    }

    def test_reviewed_only_and_priority_with_per_frame_credit(self):
        mappings = {source: {slug: "Barbell Bench Press"} for source, slug in
                    [("Everkinetic", "042"), ("Open Exercise Art", "bench"), ("Workout Guide", "bench")]}
        images = reviewed_images(self.catalogue, mappings, self.manifests)
        self.assertEqual(set(images), {"bench"})
        illustration = images["bench"]
        self.assertEqual(illustration["source"], "Workout Guide")
        first, last = illustration["poses"]
        self.assertEqual(first["adaptedFrom"], self.upstream)
        self.assertNotIn("adaptedFrom", last)
        self.assertEqual(first["author"], "Bryl Lim")
        self.assertTrue(last["url"].endswith("/frame-3.png"))
        self.assertIn(SOURCES["Workout Guide"][1], last["sourceUrl"])

    def test_rejects_unreviewed_alias_and_missing_asset(self):
        for slug, name in [("bench", "bench press"), ("missing", "Barbell Bench Press")]:
            with self.subTest(slug=slug, name=name), self.assertRaisesRegex(ValueError, "Invalid reviewed match"):
                reviewed_images(self.catalogue, {"Workout Guide": {slug: name}}, self.manifests)

    def test_shipped_illustrations_match_review_list_and_never_use_photos(self):
        catalogue = {row["name"]: row["id"] for row in
                     (json.loads(line.rstrip(",")) for line in (DOMAIN / "exercises.ts").read_text().splitlines()
                      if line.startswith("{"))}
        generated = dict(json.loads("{" + line.strip().removesuffix(",") + "}").popitem()
                         for line in (DOMAIN / "exerciseImages.ts").read_text().splitlines()
                         if line.startswith('  "'))
        reviewed = json.loads((ROOT / "database/catalogue/exercise-illustrations.json").read_text())
        expected = {}
        for source in SOURCES:
            for name in reviewed[source].values():
                expected.setdefault(catalogue[name], source)
        self.assertEqual({key: asset["source"] for key, asset in generated.items()}, expected)
        for asset in generated.values():
            self.assertEqual(asset["license"], LICENSE)
            repo, revision, _ = SOURCES[asset["source"]]
            for frame in asset["poses"]:
                self.assertTrue(frame["url"].startswith(f"https://raw.githubusercontent.com/{repo}/{revision}/"))
                self.assertTrue(frame["url"].endswith(".png"))
                self.assertTrue(frame["author"])
