"""Bundle pinned Free Exercise DB image paths and licensed wger fallbacks."""

import hashlib
import json
import re
import unicodedata
import uuid
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
API = "https://wger.de/api/v2/"
LOCK = ROOT / "database/catalogue/free-exercise-db.source.json"
# Same namespace as scripts/catalogue/import.py.
NAMESPACE = uuid.UUID("c91a0b93-1d07-4b40-af94-6f9ca37aa815")


def pinned_images(data, lock, catalogue):
    if hashlib.sha256(data).hexdigest() != lock["sha256"]:
        raise ValueError("Free Exercise DB checksum does not match the catalogue lock")
    records = json.loads(data)
    if len(records) != lock["record_count"]:
        raise ValueError("Free Exercise DB record count does not match the catalogue lock")
    ids = {exercise["id"] for exercise in catalogue}
    paths = {}
    for row in records:
        source_key = row["id"]
        exercise_id = str(uuid.uuid5(NAMESPACE, f"exercise:{lock['name']}:{source_key}"))
        if exercise_id not in ids:
            raise ValueError(f"Missing catalogue entry for {source_key}")
        for path in row.get("images", []):
            if re.fullmatch(r"[\w-]+/[0-9]+\.jpg", path) and path.startswith(f"{source_key}/"):
                paths[exercise_id] = quote(path)
                break
    return paths


def wger_rows(endpoint):
    url = f"{API}{endpoint}/?limit=100"
    while url:
        if not url.startswith(API):
            raise ValueError(f"Unexpected pagination URL: {url}")
        with urlopen(url, timeout=30) as response:
            page = json.load(response)
        yield from page["results"]
        url = page["next"]


def key(name):
    return " ".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", name).casefold()))


def https_url(value, host=None):
    parsed = urlsplit(value)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username is not None:
        return None
    if host and parsed.netloc != host:
        return None
    return urlunsplit(parsed._replace(scheme="https"))


def image_credit(image, licenses):
    license_row = licenses.get(image["license"])
    if not license_row:
        return None
    url = https_url(license_row["url"], "creativecommons.org")
    if not url or not re.fullmatch(r"/(?:licenses/(?:by|by-sa)/\d+\.\d+|publicdomain/zero/1\.0)(?:/[^/]+)?/?", urlsplit(url).path):
        return None
    original = https_url(image["image"], "wger.de")
    author = image.get("license_author", "").strip()
    if not original or not author:
        return None
    result = {
        "url": https_url((image.get("thumbnails") or {}).get("small") or "", "wger.de") or original,
        "author": author,
        "license": license_row["short_name"],
        "licenseUrl": url,
        "sourceUrl": https_url(image.get("license_object_url") or "") or original,
    }
    if title := image.get("license_title", "").strip():
        result["title"] = title
    return result


def match_images(catalogue, exercises, images, licenses, english_id):
    canonical, aliases = defaultdict(set), defaultdict(set)
    for exercise in catalogue:
        canonical[key(exercise["name"])].add(exercise["id"])
        for alias in exercise["aliases"]:
            aliases[key(alias)].add(exercise["id"])
    credits = {}
    for image in sorted(images, key=lambda row: (not row["is_main"], row["id"])):
        if image["exercise"] not in credits and (credit := image_credit(image, licenses)):
            credits[image["exercise"]] = credit

    matches = defaultdict(list)
    for exercise in exercises:
        if exercise["id"] not in credits:
            continue
        # Canonical-to-canonical is stronger than any alias match. Do not remove modifiers.
        names = set()
        alternate = set()
        for translation in exercise["translations"]:
            if translation["language"] != english_id:
                continue
            names.add(key(translation["name"]))
            alternate.update(key(alias["alias"]) for alias in translation.get("aliases", []))
        exact = set().union(*(canonical[name] for name in names))
        possible = exact or set().union(*(canonical[name] | aliases[name] for name in names | alternate))
        if len(possible) == 1:
            matches[next(iter(possible))].append((bool(exact), credits[exercise["id"]]))

    result = {}
    for exercise_id, candidates in matches.items():
        best = [credit for exact, credit in candidates if exact] or [credit for _, credit in candidates]
        if len(best) == 1:
            result[exercise_id] = best[0]
    return result


def main():
    domain = ROOT / "packages/domain/src"
    catalogue = [json.loads(line.rstrip(",")) for line in (domain / "exercises.ts").read_text().splitlines()
                 if line.startswith("{")]
    lock = json.loads(LOCK.read_text())
    with urlopen(lock["download_url"], timeout=30) as response:
        paths = pinned_images(response.read(), lock, catalogue)
    repo = lock["source_url"]
    base = lock["download_url"].rsplit("/dist/", 1)[0] + "/exercises/"
    source = f"{repo}/blob/{lock['version']}/exercises/"
    english_id = next(row["id"] for row in wger_rows("language") if row["short_name"] == "en")
    licenses = {row["id"]: row for row in wger_rows("license")}
    images = list(wger_rows("exerciseimage"))
    matches = {id_: credit for id_, credit in
               match_images(catalogue, wger_rows("exerciseinfo"), images, licenses, english_id).items()
               if id_ not in paths}

    def entries(rows):
        return "".join("  " + json.dumps(k) + ": " +
                       json.dumps(v, ensure_ascii=False, separators=(",", ":")) + ",\n"
                       for k, v in sorted(rows.items()))

    output = domain / "exerciseImages.ts"
    output.write_text(
        "// Generated by tools/bundle_exercise_images.py.\n"
        "export type ExerciseImage = { url: string; sourceUrl: string; licenseUrl: string } & (\n"
        "  { source: 'Free Exercise DB' } | { source: 'wger'; author: string; license: string; title?: string }\n"
        ");\n\n"
        "const pinnedPaths: Readonly<Partial<Record<string, string>>> = {\n"
        f"{entries(paths)}}};\n\n"
        "const wgerImages: Readonly<Partial<Record<string, Omit<Extract<ExerciseImage, { source: 'wger' }>, 'source'>>>> = {\n"
        f"{entries(matches)}}};\n\n"
        "export function exerciseImage(id: string): ExerciseImage | undefined {\n"
        "  const path = pinnedPaths[id];\n"
        "  if (path) return {\n"
        "    source: 'Free Exercise DB',\n"
        f"    url: {json.dumps(base)} + path,\n"
        f"    sourceUrl: {json.dumps(source)} + path,\n"
        f"    licenseUrl: {json.dumps(lock['license_url'])},\n"
        "  };\n"
        "  const fallback = wgerImages[id];\n"
        "  return fallback && { source: 'wger', ...fallback };\n"
        "}\n", encoding="utf-8")
    print(f"{len(paths) + len(matches)}/{len(catalogue)} exercises with images "
          f"({len(paths)} Free Exercise DB and {len(matches)} wger); {output.stat().st_size} bytes")


if __name__ == "__main__":
    main()
