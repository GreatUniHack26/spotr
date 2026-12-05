"""Prepare an illustration worklist from the checksum-pinned catalogue."""

import argparse
import hashlib
import json
import re
import unicodedata
import uuid
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = ROOT / "packages/domain/src"
CATALOGUE = ROOT / "database/catalogue"
NAMESPACE = uuid.UUID("c91a0b93-1d07-4b40-af94-6f9ca37aa815")
SUPPLEMENT_POSES = {
    "running_outdoor": "Run outdoors with one foot airborne behind the hips, the opposite knee driving forward and the arms counter-swinging",
    "walking_outdoor": "Walk outdoors with the front heel touching the ground, the rear heel lifted and the opposite arm forward",
    "cycling_outdoor": "Sit on a road bike with hands on the brake hoods, one leg pressing down halfway and the opposite knee rising",
    "hiking": "Step onto a higher rock on a trail, with the entire leading foot planted and the trailing foot pushing off",
    "swimming_pool": "Swim front crawl horizontally in a pool, one arm extended in the water while the other recovers with a bent elbow",
    "ski_erg": "Stand facing the upright ski ergometer, hinged forward with softly bent knees and one overhead cable handle in each hand pulling toward the hips",
    "fan_bike": "Sit on a fan-resistance bike and pedal while pushing one moving handle forward and pulling the other back",
    "stair_climbing": "Climb a staircase with one whole foot on the higher step and the trailing heel rising from the lower step",
    "burpee": "Show the bottom push-up phase with hands under the shoulders, elbows bent and the body straight from head to heels",
    "jumping_jack": "Catch the outward jump with feet wider than hip width and both empty hands arcing upward above shoulder height",
    "assisted_pull_up_machine": "Kneel on the counterweight pad and pull toward the machine's overhead handles, elbows halfway bent and hands pronated",
    "assisted_dip_machine": "Kneel on the counterweight pad of a dip station, gripping the parallel handles with elbows partially bent and the torso nearly upright",
    "dead_hang": "Hang freely from a fixed overhead bar using a shoulder-width overhand grip, arms and legs extended without the feet touching the floor",
    "smith_machine_bench_press": "Lie on a flat bench inside the Smith rails, feet planted, gripping the fixed bar overhand as it travels halfway up from the chest",
    "chest_press_machine": "Sit against the upright back pad with feet planted and press both chest-height handles partway forward, elbows still bent",
}
SUPPLEMENT_MUSCLES = {
    "assisted_pull_up_machine": ["lats"],
    "assisted_dip_machine": ["triceps"],
    "dead_hang": ["forearms"],
    "smith_machine_bench_press": ["chest"],
    "chest_press_machine": ["chest"],
}
POSE_OVERRIDES = {
    "Iron_Cross": "Hold the body upright and suspended between two gymnastics rings, arms straight out to the sides at shoulder height and one ring gripped in each hand",
    "One-Arm_Kettlebell_Swings": "Hinge with a neutral back as the hips drive forward and a single kettlebell swings out in front in one straight arm; keep the other hand empty",
    "Push_Press": "Use a shallow knee dip and drive up through the legs with both hands gripping a barbell overhead, freezing just after the bar clears the head with elbows not yet locked",
    "Side_Bridge": "Hold a straight side plank on one forearm with the elbow directly under the shoulder, both legs extended and the feet stacked",
    "Side_Jackknife": "Lie on one side with the bottom arm on the floor and the top hand behind the head; show the upper torso and top leg lifting toward each other",
    "Decline_Dumbbell_Bench_Press": "Lie head-down on a decline bench with ankles secured, pressing one dumbbell in each hand halfway upward from chest level, hands pronated and elbows still bent",
    "One_Arm_Dumbbell_Bench_Press": "Lie supine on a flat bench with both feet planted and a single dumbbell halfway up over one side of the chest, palm facing the feet and the free hand empty",
    "Cable_Seated_Lateral_Raise": "Sit on the edge of a flat bench between two opposite low pulleys, torso bent forward over the thighs; each hand holds the opposite pulley handle and is halfway through raising it out to the side",
    "Face_Pull": "Stand facing a high pulley and pull the two ends of one rope attachment toward eye level, hands separating with both upper arms nearly horizontal",
    "Barbell_Guillotine_Bench_Press": "Lie on a flat bench with a medium-width overhand grip on the barbell; show the bar halfway down toward the neck with elbows out, not moving toward the lower chest",
    "Split_Squat_with_Dumbbells": "Keep the rear foot elevated on a bench and the front foot flat on the floor, with one dumbbell hanging from each hand; show the descent with the front knee bent in line with the toes",
}


def exercise_id(source, key):
    return str(uuid.uuid5(NAMESPACE, f"exercise:{source}:{key}"))


def slugify(name):
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")


def prompt_subject(row):
    if pose := POSE_OVERRIDES.get(row["id"]):
        return f"Show {row['name']} in a side three-quarter full-body view: {pose}."
    parts = [part.strip(" .;") for step in row["instructions"]
             for part in re.split(r"(?<=[.!?])\s+", " ".join(step.split()))]
    parts = [part for part in parts if part and not re.match(
        r"^(?:repeat|continue for|perform for|remember to|caution|variations?\s*:|tip\s*:|complete the|"
        r"(?:breathe (?:in|out)|exhale|inhale)(?:$| as you perform this (?:step|movement)$))", part, re.I)]
    if not parts:
        raise ValueError(f"No usable instructions for {row['name']}")
    marker = next((i for i, part in enumerate(parts) if re.match(
        r"^this (?:will be|is) your starting position", part, re.I)), None)
    if marker is not None:
        del parts[marker]
    setup_end = marker if marker and marker < 7 else next((i for i, part in enumerate(parts[1:5], 1) if re.match(
        r"^(?:now |then |from this position,? )|^(?:lower|raise|pull|press|push|"
        r"lift|curl|extend|drive|slowly|flex|begin the|contract|rotate)\b", part, re.I)), None)
    setup = "; ".join(parts[:setup_end or 2])
    action = "; ".join(parts[setup_end or 2:][:2])
    held = row["category"] == "stretching" or bool(re.search(
        r"\b(?:hold|plank|hang|isometric)\b", row["name"], re.I))
    phase = "representative held position" if held else "representative mid-rep position"
    view = "rear three-quarter" if re.search(r"\b(?:rear delt|reverse fly|face pull)\b", row["name"], re.I) else "side three-quarter"
    return (f"Show {row['name']} in a {view} full-body view, with the working limbs and equipment visible: "
            f"{setup}. Freeze at the {phase}{f' from this movement cue: {action}' if action else ''}.")


def build_worklist(data):
    lock = json.loads((CATALOGUE / "free-exercise-db.source.json").read_text())
    if hashlib.sha256(data).hexdigest() != lock["sha256"]:
        raise ValueError("Catalogue checksum mismatch")
    upstream = {exercise_id(lock["name"], row["id"]): row for row in json.loads(data)}
    supplement = json.loads((CATALOGUE / "spotr-supplement-v1.json").read_text())
    curated = {exercise_id(supplement["source"]["name"], row["key"]): row["key"]
               for row in supplement["exercises"]}
    reviewed = set().union(*(source.values() for source in json.loads(
        (CATALOGUE / "exercise-illustrations.json").read_text()).values()))
    equipment = dict(json.loads("{" + line.strip().removesuffix(",") + "}").popitem()
                     for line in (DOMAIN / "exerciseEquipment.ts").read_text().splitlines()
                     if line.startswith('  "'))
    exercises = [json.loads(line.rstrip(",")) for line in (DOMAIN / "exercises.ts").read_text().splitlines()
                 if line.startswith("{")]
    names = Counter(slugify(row["name"]) for row in exercises)
    worklist = []
    for exercise in exercises:
        id_, name = exercise["id"], exercise["name"]
        if name in reviewed:
            continue
        slug = slugify(name)
        if names[slug] > 1:
            slug += f"-{id_}"
        if id_ in upstream:
            row = upstream[id_]
            subject, muscles = prompt_subject(row), row["primaryMuscles"]
        else:
            key = curated[id_]
            subject = f"Show {name} in a side three-quarter full-body view: {SUPPLEMENT_POSES[key]}."
            muscles = SUPPLEMENT_MUSCLES.get(key, [])
        worklist.append(dict(id=id_, slug=slug, name=name, equipment=equipment.get(id_, []),
                             primaryMuscles=muscles, prompt_subject=subject))
    return sorted(worklist, key=lambda row: row["slug"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogue_json", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    worklist = build_worklist(args.catalogue_json.read_bytes())
    args.manifest.write_text(json.dumps(worklist, ensure_ascii=False, indent=2) + "\n")
    print(f"Wrote {len(worklist)} prompts to {args.manifest}")


if __name__ == "__main__":
    main()
