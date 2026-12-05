import hashlib
import json
import unittest

from tools.bundle_exercise_images import match_images, pinned_images


class PinnedImageTests(unittest.TestCase):
    def test_uses_source_ids_and_skips_missing_or_unrelated_paths(self):
        records = [
            {"id": "Barbell_Bench_Press_-_Medium_Grip",
             "images": ["Other/0.jpg", "Barbell_Bench_Press_-_Medium_Grip/1.jpg",
                        "Barbell_Bench_Press_-_Medium_Grip/0.jpg"]},
            {"id": "Kettlebell_Halo", "images": []},
        ]
        data = json.dumps(records).encode()
        lock = {"name": "Free Exercise DB", "sha256": hashlib.sha256(data).hexdigest(), "record_count": 2}
        catalogue = [{"id": "4e14c155-4dde-55f4-8451-59f9feefb4e2"}, {"id": "3e82e670-cc05-5efc-bbd4-772556309523"}]
        self.assertEqual(pinned_images(data, lock, catalogue),
                         {catalogue[0]["id"]: "Barbell_Bench_Press_-_Medium_Grip/1.jpg"})
        with self.assertRaisesRegex(ValueError, "checksum"):
            pinned_images(data + b" ", lock, catalogue)


def exercise(id_, name, aliases=(), language=2):
    return {"id": id_, "translations": [
        {"language": language, "name": name, "aliases": [{"alias": alias} for alias in aliases]},
    ]}


def image(id_, exercise_id, author="Example Author", license_id=1, main=True):
    return {"id": id_, "exercise": exercise_id, "is_main": main, "license": license_id,
            "image": f"https://wger.de/media/{id_}.png", "license_author": author,
            "thumbnails": {"small": f"https://wger.de/media/{id_}-small.png"},
            "license_object_url": "https://example.com/original"}


class ExerciseImageTests(unittest.TestCase):
    catalogue = [
        {"id": "bench", "name": "Barbell Bench Press - Medium Grip", "aliases": ["bench press"]},
        {"id": "incline", "name": "Incline Bench Press", "aliases": ["incline press"]},
        {"id": "pull", "name": "Pull-Up", "aliases": ["pullups"]},
    ]
    licenses = {
        1: {"short_name": "CC-BY-SA 4", "url": "https://creativecommons.org/licenses/by-sa/4.0/"},
        2: {"short_name": "CC-BY-NC", "url": "https://creativecommons.org/licenses/by-nc/4.0/"},
    }

    def match(self, exercises, images):
        return match_images(self.catalogue, exercises, images, self.licenses, 2)

    def test_matches_by_canonical_name_and_alias_and_keeps_credit(self):
        matches = self.match([exercise(1, "Bench Press"), exercise(2, "Pull Up")],
                             [image(3, 1, main=False), image(2, 2), image(1, 1)])
        self.assertEqual(set(matches), {"bench", "pull"})
        self.assertEqual(matches["bench"], {
            "url": "https://wger.de/media/1-small.png", "author": "Example Author",
            "license": "CC-BY-SA 4", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
            "sourceUrl": "https://example.com/original",
        })

    def test_skips_variants_ambiguity_non_english_and_ineligible_images(self):
        names = [exercise(1, "Wide Grip Bench Press"), exercise(2, "Press", ["bench press", "incline press"]),
                 exercise(3, "Bench Press", language=1), exercise(4, "Incline Bench Press"),
                 exercise(5, "Pull Up")]
        images = [image(1, 1), image(2, 2), image(3, 3), image(4, 4, author=""), image(5, 5, license_id=2)]
        self.assertEqual(self.match(names, images), {})

    def test_prefers_canonical_match_and_skips_tied_matches(self):
        names = [exercise(1, "Incline Press"), exercise(2, "Incline Bench Press"),
                 exercise(3, "Pull Up"), exercise(4, "Pull-Up")]
        self.assertEqual(self.match(names, [image(i, i) for i in range(1, 5)])["incline"]["url"],
                         "https://wger.de/media/2-small.png")
        self.assertNotIn("pull", self.match(names, [image(i, i) for i in range(1, 5)]))
