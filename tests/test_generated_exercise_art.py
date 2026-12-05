import unittest

from tools.bundle_generated_exercise_art import ASSET_PATH, make_index, reviewed_entries
from tools.prepare_generated_exercise_art import prompt_subject


class GeneratedArtTests(unittest.TestCase):
    manifest = [{"id": "one", "slug": "overhead-press"}, {"id": "two", "slug": "face-pull"}]

    def test_only_reviewed_manifest_entries_can_be_published(self):
        entries = reviewed_entries(self.manifest, ["face-pull"])
        revision = "a" * 40
        paths = {f"{ASSET_PATH}/{slug}.webp" for slug in ("overhead-press", "face-pull")}
        index = make_index(revision, entries, paths)
        self.assertIn(revision, index)
        self.assertIn('"two": "face-pull"', index)
        self.assertNotIn("overhead-press", index)
        for bad in (["face-pull", "face-pull"], ["other"], ["../face-pull"]):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                reviewed_entries(self.manifest, bad)
        with self.assertRaisesRegex(ValueError, "No published WebP"):
            make_index(revision, entries, set())
        with self.assertRaisesRegex(ValueError, "full commit SHA"):
            make_index("main", entries, paths)

    def test_prompt_uses_pose_setup_and_motion_from_instructions(self):
        text = prompt_subject({
            "id": "test",
            "name": "Test Cable Row",
            "category": "strength",
            "instructions": ["Sit on the low-pulley station. Grip the V-handle in both hands.",
                             "This will be your starting position.",
                             "Pull the handle toward the waist. Repeat for ten reps."],
        })
        for part in ("side three-quarter", "low-pulley station", "both hands", "toward the waist", "mid-rep"):
            self.assertIn(part, text)
        self.assertNotIn("ten reps", text)

    def test_iron_cross_prompt_matches_dumbbell_catalogue_entry(self):
        text = prompt_subject({"id": "Iron_Cross", "name": "Iron Cross", "equipment": "dumbbell", "instructions": []})
        self.assertIn("one dumbbell in each hand", text)
        self.assertNotIn("rings", text)
