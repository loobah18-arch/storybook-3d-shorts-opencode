#!/usr/bin/env python3
"""Hard gate: safe margins, caption clear band, face/caption collision & occlusion resolver."""
import argparse
import json
import sys
from collections import Counter
from pathlib import Path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("framing_json")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    p = Path(args.framing_json)
    errors: list[str] = []
    rep: dict = {"gate": "framing_and_occlusion_qa", "ok": False, "errors": errors}
    if not p.exists():
        errors.append(f"missing framing report: {p}")
    else:
        data = json.loads(p.read_text(encoding="utf-8"))
        if data.get("error"):
            errors.append(f"framing report error: {data['error']}")
        shots_checked = int(data.get("shots_checked") or 0)
        violations = data.get("violations") or []
        kinds = Counter(v.get("kind", "unknown") for v in violations)
        if shots_checked < 30:
            errors.append(f"too few framing samples checked: {shots_checked}")
        if not data.get("safe") or data["safe"].get("side", 0) < 108 or data["safe"].get("top", 0) < 230:
            errors.append(f"unsafe safe-margin config: {data.get('safe')!r}")
        for kind in ("top_safe_margin", "side_safe_margin", "bottom_clip", "caption_side_margin", "caption_face_collision"):
            if kinds.get(kind):
                sample = next(v.get("detail", "") for v in violations if v.get("kind") == kind)
                errors.append(f"{kind}: {kinds[kind]} violations (e.g. {sample})")
        if data.get("occluders_resolved", 0) == 0 and shots_checked > 0:
            # No occluder rays hit in this story is legal, but the resolver must have run.
            if "occluders_resolved" not in data:
                errors.append("occlusion resolver did not report (occluders_resolved missing)")
        rep.update({
            "shots_checked": shots_checked,
            "occluders_resolved": data.get("occluders_resolved"),
            "occluders_hidden": data.get("occluders_hidden"),
            "violations": len(violations),
            "violation_kinds": dict(kinds),
        })
    rep["ok"] = not errors
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(f"framing_and_occlusion_qa: {'PASS' if not errors else 'FAIL'} ({len(errors)} errors, {rep.get('violations', '?')} violations)")
    for x in errors:
        print("  -", x)
    sys.exit(0 if not errors else 1)


if __name__ == "__main__":
    main()
