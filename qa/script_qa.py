#!/usr/bin/env python3
"""Hard gate: story schema, manifest-closed IDs, 7-beat arc, POV lock, chronology, props."""
import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
MANIFEST = json.loads((ROOT / "studio" / "manifest.json").read_text(encoding="utf-8"))
SCENE_WORLD = {sc: w for w, scs in MANIFEST["scenes"].items() for sc in scs}
RANK = MANIFEST["time_of_day_rank"]


def check(story: dict) -> list[str]:
    e: list[str] = []
    if story.get("schema_version") != 2:
        e.append(f"schema_version must be 2, got {story.get('schema_version')!r}")
    segs = story.get("segments")
    if not isinstance(segs, list) or not (18 <= len(segs) <= 26):
        return e + [f"segments must contain 18-26 beats, got {len(segs) if isinstance(segs, list) else 'none'}"]
    beats_seen = set()
    prev_rank = -1.0
    for i, s in enumerate(segs):
        tag = f"seg {i + 1}"
        for k, valid in (
            ("world", tuple(MANIFEST["worlds"])),
            ("light", tuple(MANIFEST["lights"])),
            ("weather", tuple(MANIFEST["weathers"])),
            ("scene", tuple(SCENE_WORLD)),
            ("who", tuple(MANIFEST["who"])),
            ("actor", tuple(MANIFEST["actors"])),
            ("mood", tuple(MANIFEST["moods"])),
            ("speaker", ("narrator", "hero", "partner", "third")),
        ):
            if s.get(k) not in valid:
                e.append(f"{tag}: invalid {k}={s.get(k)!r}")
        for k, valid in (
            ("hero_action", MANIFEST["actions"]),
            ("partner_action", MANIFEST["actions"]),
            ("third_action", MANIFEST["actions"]),
            ("hero_expr", MANIFEST["expressions"]),
            ("partner_expr", MANIFEST["expressions"]),
            ("third_expr", MANIFEST["expressions"]),
        ):
            if s.get(k) not in valid:
                e.append(f"{tag}: invalid {k}={s.get(k)!r}")
        for k in ("hero_prop", "partner_prop", "third_prop"):
            if s.get(k) not in (None, *MANIFEST["props"]):
                e.append(f"{tag}: invalid {k}={s.get(k)!r}")
        if s.get("sfx") not in (None, *MANIFEST["sfx"]):
            e.append(f"{tag}: invalid sfx={s.get('sfx')!r}")
        if s.get("shot_preset") not in (None, *MANIFEST["shot_presets"]):
            e.append(f"{tag}: invalid shot_preset={s.get('shot_preset')!r}")
        if s.get("scene") in SCENE_WORLD and s.get("world") != SCENE_WORLD[s["scene"]]:
            e.append(f"{tag}: scene {s.get('scene')} belongs to {SCENE_WORLD[s['scene']]}, not {s.get('world')}")
        beat = s.get("beat")
        if not isinstance(beat, int) or not (1 <= beat <= 7):
            e.append(f"{tag}: beat must be 1..7, got {beat!r}")
        else:
            beats_seen.add(beat)
        pause = s.get("pauseAfterMs")
        if not isinstance(pause, (int, float)) or not (250 <= pause <= 700):
            e.append(f"{tag}: pauseAfterMs {pause!r} outside 250..700")
        tod = s.get("time_of_day")
        if tod not in RANK:
            e.append(f"{tag}: missing/invalid time_of_day={tod!r}")
        rank = RANK.get(s.get("light"), -1)
        if rank < 0:
            e.append(f"{tag}: unknown light rank for {s.get('light')!r}")
        elif rank < prev_rank - 1e-9:
            e.append(f"{tag}: time-of-day flips backwards ({s.get('light')} after rank {prev_rank})")
        else:
            prev_rank = rank
        txt = s.get("text") or ""
        if not isinstance(txt, str) or len(txt.split()) < 8:
            e.append(f"{tag}: empty/too-short narration")
        if re.search(r"\b([A-Za-z']+)\s+\1\b", txt, re.I):
            e.append(f"{tag}: duplicate adjacent word in narration")
        narration = re.sub(r'"[^"]*"|“[^”]*”', " ", txt)
        if re.search(r"\b(?:you|your|yours|yourself|yourselves)\b", narration, re.I):
            e.append(f"{tag}: POV lock broken ('you' outside dialogue)")
        if not re.search(r"\b(?:i|i'm|i've|i'd|i'll|me|my|mine|myself|we|we're|we've|we'd|we'll|us|our|ours|ourselves)\b", narration, re.I):
            e.append(f"{tag}: narration outside quotes lacks first-person POV")
        if not re.search(r'["“]', txt) and s.get("speaker", "narrator") != "narrator":
            e.append(f"{tag}: speaker={s.get('speaker')!r} requires quoted dialogue (narration stays narrator)")
        if "\n" in txt:
            e.append(f"{tag}: narration must be a single line")
        if s.get("diegetic") is not None:
            d = s["diegetic"]
            if not isinstance(d, dict) or d.get("kind") not in ("lantern_lit", "box_open", "note_found", "counter") or not isinstance(d.get("value"), (int, float)):
                e.append(f"{tag}: invalid diegetic state {d!r}")
        # Strict prop ownership tracking through handover beats.
        tr = s.get("prop_transfer")
        if isinstance(tr, dict):
            if tr.get("prop") not in MANIFEST["props"] or tr.get("from") not in MANIFEST["actors"] or tr.get("to") not in MANIFEST["actors"]:
                e.append(f"{tag}: invalid prop_transfer {tr!r}")
            else:
                if (s.get(f"{tr['from']}_prop") == tr["prop"]):
                    e.append(f"{tag}: prop_transfer left {tr['prop']} still held by {tr['from']}")
                if s.get(f"{tr['to']}_prop") != tr["prop"]:
                    e.append(f"{tag}: prop_transfer target {tr['to']} not holding {tr['prop']}")

        if s.get("light") == "sunrise" and s.get("world") == "cozy_room":
            e.append(f"{tag}: sunrise staged indoors")
        if i == len(segs) - 1:
            if s.get("light") != "sunrise":
                e.append("final beat must be sunrise")
            if s.get("world") == "cozy_room":
                e.append("finale must be exterior")
            if s.get("speaker") != "narrator":
                e.append("final beat must be narrator")
    if beats_seen != set(range(1, 8)):
        e.append(f"7-beat arc incomplete: seen {sorted(beats_seen)}")
    words = sum(len((s.get("text") or "").split()) for s in segs)
    if not (300 <= words <= 650):
        e.append(f"word count {words} outside 300..650")
    fp = sum(1 for s in segs if re.search(r"\b(?:i|i'm|i've|i'd|i'll|me|my|mine|myself|we|us|our|ours|ourselves)\b", s.get("text") or "", re.I))
    if fp < len(segs) - 2:
        e.append(f"first-person beats {fp} < {len(segs) - 2}")
    active = 0
    for s in segs:
        narr = re.sub(r'"[^"]*"|“[^”]*”', " ", s.get("text") or "")
        if re.search(r"\b(?:i|i'm|i've|i'd|i'll|we|we're|we've|we'd|we'll)\b", narr, re.I):
            active += 1
    if active < len(segs) - 2:
        e.append(f"active narrator POV beats {active} < {len(segs) - 2}")
    hero_name = ((story.get("cast") or {}).get("hero") or {}).get("name") or ""
    if hero_name and hero_name.lower() not in ("i", "me", "hero"):
        for i, s in enumerate(segs):
            narr = re.sub(r'"[^"]*"|“[^”]*”', " ", s.get("text") or "")
            for m in re.finditer(r"\b" + re.escape(hero_name) + r"\b", narr, re.I):
                pre = narr[max(0, m.start() - 18):m.start()]
                if not re.search(r"\b(?:i am|i'm|my name is|call me|this is)\s*$", pre, re.I):
                    e.append(f"seg {i + 1}: narration uses hero name {hero_name!r} in third person")
    return e


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    story = json.loads(Path(args.story).read_text(encoding="utf-8"))
    errors = check(story)
    rep = {"gate": "script_qa", "ok": not errors, "errors": errors, "segments": len(story.get("segments", []))}
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(f"script_qa: {'PASS' if not errors else 'FAIL'} ({len(errors)} errors)")
    for x in errors[:20]:
        print("  -", x)
    sys.exit(0 if not errors else 1)


if __name__ == "__main__":
    main()
