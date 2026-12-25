#!/usr/bin/env python3
"""Hard gate: deterministic caption words, chunk limits, sanitized/restored homographs, lipsync amp."""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "audio"))
from sanitizer import sanitize_for_tts  # noqa: E402

HOMO_REV = {"red": "read", "lyve": "live", "liv": "live", "wynd": "wind", "tare": "tear", "teer": "tear"}


def _norm_tok(t: str) -> str:
    return re.sub(r"[^a-z0-9']", "", t.lower().replace("-", ""))


def toks(s: str) -> list[str]:
    # Hyphenated compounds count as one caption word (matching TTS word boundaries).
    s = re.sub(r"[\u2010\u2011\u2013]", "-", s)
    return [_norm_tok(t) for t in re.findall(r"[A-Za-z0-9]+(?:['-][A-Za-z]+)*", s)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("timings")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    story = json.loads(Path(args.story).read_text(encoding="utf-8"))
    tim = json.loads(Path(args.timings).read_text(encoding="utf-8"))
    errors: list[str] = []
    words = tim.get("words") or []
    segs = tim.get("segments") or []
    if not words:
        errors.append("timings.words is empty")

    # Per-segment word coverage and timestamp ordering.
    by_seg: dict[int, list[dict]] = {}
    for w in words:
        if w.get("speaker") not in ("narrator", "hero", "partner", "third"):
            errors.append(f"word {w.get('w')!r} has invalid speaker {w.get('speaker')!r}")
        if not (isinstance(w.get("t0"), (int, float)) and isinstance(w.get("t1"), (int, float)) and w["t1"] > w["t0"]):
            errors.append(f"bad word timestamps for {w.get('w')!r}")
        seg = w.get("seg")
        by_seg.setdefault(seg, []).append(w)
    for i, b in enumerate(segs):
        tag = f"seg {i + 1}"
        ws = by_seg.get(i, [])
        if not ws:
            errors.append(f"{tag}: no word timestamps")
            continue
        prev_t = float(b.get("start", 0)) - 0.05
        for w in ws:
            if w["t0"] < prev_t - 0.06:
                errors.append(f"{tag}: word timestamps not monotonic at {w.get('w')!r}")
            if w["t1"] > float(b.get("end", 0)) + 0.35:
                errors.append(f"{tag}: word {w.get('w')!r} spills past segment end")
            prev_t = max(prev_t, w["t0"])
        # Sanitize per speech part (narration / each quoted span) exactly as TTS does,
        # so sanitizer dedup does not erase a word across a narration/quote boundary.
        parts = [m.group(0) for m in re.finditer(r'"[^"]{1,400}"|“[^”]{1,400}”|[^"“]+', b.get("text", "")) if m.group(0).strip()]
        orig_expect, expect, part_ids = [], [], []
        for pi, part in enumerate(parts):
            orig_toks = toks(part)
            if not re.search(r"[A-Za-z]", part):
                continue
            orig_expect.extend(orig_toks)
            exp_toks = toks(sanitize_for_tts(part))
            expect.extend(exp_toks)
            part_ids.extend([pi] * len(exp_toks))
        got = [_norm_tok(w["w"]) for w in ws]
        if len(got) != len(expect):
            errors.append(f"{tag}: caption token count {len(got)} != narration {len(expect)}")
        else:
            bad = [(g, x) for g, x in zip(got, expect) if g != x and HOMO_REV.get(x) != g]
            if bad:
                errors.append(f"{tag}: caption words diverge from narration: {bad[:4]}")
            for g, raw, exp, orig in zip(got, ws, expect, orig_expect):
                # Only a respelling of an original homograph is a bug (a literal "red book" is fine).
                if HOMO_REV.get(exp) == orig and g == exp:
                    errors.append(f"{tag}: unreverted homograph on screen: {raw['w']!r}")
        # Duplicate adjacent words within one spoken part.
        for j in range(1, len(got)):
            if got[j] == got[j - 1] and j < len(part_ids) and part_ids[j] == part_ids[j - 1]:
                errors.append(f"{tag}: duplicate adjacent caption word {got[j]!r}")

    # Deterministic chunking check mirroring captions.ts (1-2 words, <=14 chars unless single word).
    cur: list[dict] = []
    chunks: list[list[dict]] = []
    for w in words:
        if cur:
            prev = cur[-1]
            wl = w["w"].lower()
            break_now = (
                len(cur) >= 2
                or prev.get("seg") != w.get("seg")
                or (w.get("t0", 0) - prev.get("t1", 0)) > 0.32
                or bool(re.search(r"[.!?]$", prev.get("w", "")))
                or (len(" ".join(x["w"] for x in cur)) + 1 + len(w["w"]) > 14)
            )
            if break_now:
                chunks.append(cur)
                cur = []
        cur.append(w)
    if cur:
        chunks.append(cur)
    for ch in chunks:
        if len(ch) > 2:
            errors.append(f"caption chunk >2 words: {[x['w'] for x in ch]}")
        if len(" ".join(x["w"] for x in ch)) > 30:
            errors.append(f"caption chunk too long: {[x['w'] for x in ch]}")

    # Audio amplitude array for lipsync.
    amp = tim.get("amp") or []
    if len(amp) != int(tim.get("total_frames") or -1):
        errors.append(f"amp length {len(amp)} != total_frames {tim.get('total_frames')}")
    if amp and (max(amp) > 1.0 or min(amp) < 0.0):
        errors.append("amp values outside 0..1")
    if amp and max(amp) < 0.05:
        errors.append("amp array is effectively silent (mouth never speaks)")

    variance = tim.get("voice_name") == "multi-voice" or len(tim.get("voices_used") or []) > 1
    speakers = {w.get("speaker", "narrator") for w in words}
    side_speakers = speakers - {"narrator", "hero"}
    if side_speakers and not variance:
        errors.append(f"multi-speaker story but timings reports single voice: {sorted(side_speakers)}")
    # Strict POV: side-character voices may only speak quoted dialogue, never narration prose.
    for i, b in enumerate(segs):
        tag = f"seg {b.get('id', '?')}"
        seg_ws = by_seg.get(i, [])
        if not seg_ws:
            continue
        for role in ("partner", "third"):
            if any(w.get("speaker") == role for w in seg_ws) and not re.search(r'["“]', b.get("text", "")):
                errors.append(f"{tag}: {role} voice used with no quoted dialogue")
        if side_speakers and seg_ws:
            # Segments with no quotes must be 100% narrator/hero voice.
            if not re.search(r'["“]', b.get("text", "")) and any(w.get("speaker") in ("partner", "third") for w in seg_ws):
                errors.append(f"{tag}: side-character voice narrates prose instead of quoted speech")
    if not (Path(__file__).resolve().parent.parent / "studio" / "src" / "captions.ts").exists():
        errors.append("single deterministic caption renderer missing")

    rep = {"gate": "caption_qa", "ok": not errors, "errors": errors, "words": len(words), "chunks": len(chunks), "speakers": sorted(speakers)}
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(f"caption_qa: {'PASS' if not errors else 'FAIL'} ({len(errors)} errors; {len(words)} words, {len(chunks)} chunks)")
    for x in errors[:20]:
        print("  -", x)
    sys.exit(0 if not errors else 1)


if __name__ == "__main__":
    main()
