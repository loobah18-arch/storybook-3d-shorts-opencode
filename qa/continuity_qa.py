#!/usr/bin/env python3
"""Hard gate: story/timings consistency, 2-4 s shot grammar, chronology, ownership & video A/V sync."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
MANIFEST = json.loads((ROOT / "studio" / "manifest.json").read_text(encoding="utf-8"))
SCENE_WORLD = {sc: w for w, scs in MANIFEST["scenes"].items() for sc in scs}
RANK = MANIFEST["time_of_day_rank"]


def ffprobe_duration(path: str) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path],
        capture_output=True, text=True, check=True,
    ).stdout
    return float(json.loads(out)["format"]["duration"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("timings")
    ap.add_argument("--video", default="")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    story = json.loads(Path(args.story).read_text(encoding="utf-8"))
    tim = json.loads(Path(args.timings).read_text(encoding="utf-8"))
    errors: list[str] = []
    tag = "continuity_qa"

    ss, ts = story.get("segments", []), tim.get("segments", [])
    if len(ss) != len(ts):
        errors.append(f"segment count mismatch story={len(ss)} timings={len(ts)}")
    fps = tim.get("fps")
    if fps != 30:
        errors.append(f"fps must be 30, got {fps}")
    dur = float(tim.get("duration") or 0)
    total_frames = int(tim.get("total_frames") or 0)
    if abs(total_frames - round(dur * 30)) > 2:
        errors.append(f"total_frames {total_frames} does not match duration {dur}s @30fps")

    prev_rank = -1.0
    shots = 0
    prev_end = None
    for i, (a, b) in enumerate(zip(ss, ts)):
        t = f"seg {i + 1}"
        if a.get("id") != b.get("id"):
            errors.append(f"{t}: id mismatch {a.get('id')} vs {b.get('id')}")
        if (a.get("text") or "").strip() != (b.get("text") or "").strip():
            errors.append(f"{t}: narration text changed between story and timings")
        if i == 0:
            if not (0.0 <= float(b.get("start", -1)) <= 1.0):
                errors.append(f"first segment starts at {b.get('start')} (expected 0..1s)")
        elif prev_end is not None and abs(float(b.get("start", -1)) - prev_end) > 0.02:
            errors.append(f"{t}: timeline gap/overlap start={b.get('start')} prev_end={prev_end}")
        if not (b.get("end", 0) > b.get("start", 0)):
            errors.append(f"{t}: non-positive duration")
        prev_end = float(b.get("end", 0))
        if b.get("world") != a.get("world") or b.get("scene") != a.get("scene"):
            errors.append(f"{t}: world/scene diverged in timings")
        if SCENE_WORLD.get(b.get("scene")) != b.get("world"):
            errors.append(f"{t}: scene {b.get('scene')} does not belong to world {b.get('world')}")
        rank = RANK.get(b.get("light"), -1)
        if rank < prev_rank - 1e-9:
            errors.append(f"{t}: light progression flips backwards ({b.get('light')})")
        else:
            prev_rank = rank
        if b.get("world") == "cozy_room" and b.get("light") == "sunrise":
            errors.append(f"{t}: sunrise interior")
        # Sub-shots: contiguous, cover segment, 1.5-4.5 s each.
        subs = b.get("sub_shots") or []
        if not subs:
            errors.append(f"{t}: missing sub_shots")
        else:
            if abs(subs[0].get("u0", 0)) > 1e-3 or abs(subs[-1].get("u1", 0) - 1) > 1e-3:
                errors.append(f"{t}: sub_shots do not cover segment")
            sdur = max(0.01, float(b["end"]) - float(b["start"]))
            for k, sh in enumerate(subs):
                if sh.get("preset") not in MANIFEST["shot_presets"]:
                    errors.append(f"{t}: invalid sub-shot preset {sh.get('preset')!r}")
                if k and abs(sh.get("u0", 0) - subs[k - 1].get("u1", 0)) > 1e-3:
                    errors.append(f"{t}: sub-shot gap at {k}")
                if abs(sh.get("start", 0) - (b["start"] + sh.get("u0", 0) * sdur)) > 0.03:
                    errors.append(f"{t}: sub-shot {k} start mismatch")
                d = sh.get("end", 0) - sh.get("start", 0)
                if not (1.4 <= d <= 4.6):
                    errors.append(f"{t}: sub-shot {k} duration {d:.2f}s outside 1.4..4.6s")
            shots += len(subs)
        tr = a.get("prop_transfer")
        if isinstance(tr, dict):
            if a.get(f"{tr.get('from')}_prop") == tr.get("prop"):
                errors.append(f"{t}: prop_transfer source still holds {tr.get('prop')}")
            if a.get(f"{tr.get('to')}_prop") != tr.get("prop"):
                errors.append(f"{t}: prop_transfer target missing {tr.get('prop')}")
    if not (35 <= shots <= 65):
        errors.append(f"total shot count {shots} outside 40-60 target band (35..65 hard)")
    avg = dur / max(1, shots)
    if not (1.9 <= avg <= 4.6):
        errors.append(f"average shot length {avg:.2f}s outside 2-4s target band")
    if rt := tim.get("shot_count"):
        if int(rt) != shots:
            errors.append(f"timings.shot_count {rt} != counted {shots}")
    if args.video:
        vd = ffprobe_duration(args.video)
        if abs(vd - dur) > 0.5:
            errors.append(f"video duration {vd:.2f}s != timings duration {dur:.2f}s")
        if args.video:
            # audio stream must exist
            pr = json.loads(subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "json", args.video],
                capture_output=True, text=True, check=True).stdout)
            kinds = {s["codec_type"] for s in pr["streams"]}
            if "audio" not in kinds or "video" not in kinds:
                errors.append(f"missing stream(s): {sorted(kinds)}")

    rep = {"gate": tag, "ok": not errors, "errors": errors, "shots": shots, "avg_shot_s": round(dur / max(1, shots), 2), "duration": dur}
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(f"{tag}: {'PASS' if not errors else 'FAIL'} ({len(errors)} errors; {shots} shots, avg {rep['avg_shot_s']}s)")
    for x in errors[:20]:
        print("  -", x)
    sys.exit(0 if not errors else 1)


if __name__ == "__main__":
    main()
