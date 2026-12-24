#!/usr/bin/env python3
"""Hard gate: -14 LUFS +/-1, no clipping, no >2 s silence except final fade, 48 kHz stereo."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path


def run(*cmd: str) -> str:
    return subprocess.run(cmd, capture_output=True, text=True).stderr


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    errors: list[str] = []
    info: dict = {}
    pr = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
         "stream=codec_name,sample_rate,channels:format=duration", "-of", "json", args.video],
        capture_output=True, text=True, check=True,
    ).stdout
    pr = json.loads(pr)
    if not pr.get("streams"):
        errors.append("no audio stream")
        dur = 0.0
    else:
        st = pr["streams"][0]
        dur = float(pr["format"]["duration"])
        info.update({"codec": st.get("codec_name"), "sample_rate": int(st.get("sample_rate", 0)), "channels": int(st.get("channels", 0)), "duration": dur})
        if info["sample_rate"] != 48000:
            errors.append(f"sample rate {info['sample_rate']} != 48000")
        if info["channels"] != 2:
            errors.append(f"channels {info['channels']} != 2")

    e = run("ffmpeg", "-hide_banner", "-nostats", "-i", args.video, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-")
    tail = e[e.rfind("Summary:"):] if "Summary:" in e else ""
    mi = re.search(r"I:\s*(-?[\d.]+)\s*LUFS", tail)
    mp = re.search(r"Peak:\s*(-?[\d.]+)\s*dBFS", tail)
    ml = re.search(r"LRA:\s*([\d.]+)\s*LU", tail)
    I = float(mi.group(1)) if mi else None
    peak = float(mp.group(1)) if mp else None
    lra = float(ml.group(1)) if ml else None
    info.update({"integrated_lufs": I, "true_peak_dbfs": peak, "lra": lra})
    if I is None or abs(I + 14.0) > 1.0:
        errors.append(f"integrated loudness {I} LUFS outside -14 +/-1")
    if peak is None or peak > -0.2:
        errors.append(f"true peak {peak} dBFS too hot / clipping risk")
    if lra is not None and lra > 9.0:
        errors.append(f"LRA {lra} LU too wide")

    # Clipping check via astats on decoded samples.
    a = run("ffmpeg", "-hide_banner", "-nostats", "-i", args.video, "-map", "0:a:0", "-af", "astats=metadata=1:reset=0", "-f", "null", "-")
    pmax = re.search(r"Peak level dB:\s*(-?[\d.]+)", a)
    flat = re.search(r"Flat factor:\s*([\d.]+)", a)
    if pmax and float(pmax.group(1)) > -0.05:
        errors.append(f"sample peak {pmax.group(1)} dBFS clips")
    if flat and float(flat.group(1)) > 4.0:
        errors.append(f"Flat factor {flat.group(1)} suggests clipping")
    info.update({"sample_peak_dbfs": float(pmax.group(1)) if pmax else None, "flat_factor": float(flat.group(1)) if flat else None})

    # Silences >2 s only allowed during the final 2.5 s fade.
    s = run("ffmpeg", "-hide_banner", "-nostats", "-i", args.video, "-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=1.0", "-f", "null", "-")
    starts = [float(x) for x in re.findall(r"silence_start:\s*(-?[\d.]+)", s)]
    ends = [float(x) for x in re.findall(r"silence_end:\s*(-?[\d.]+)", s)]
    durs = [float(x) for x in re.findall(r"silence_duration:\s*([\d.]+)", s)]
    long_bad = []
    for i, (st, du) in enumerate(zip(starts, durs)):
        en = ends[i] if i < len(ends) else dur
        if du > 2.0 and en < dur - 2.6:
            long_bad.append((round(st, 2), round(en, 2), round(du, 2)))
    if long_bad:
        errors.append(f"dead air >2s mid-film: {long_bad}")
    info["silences_over_2s"] = long_bad

    rep = {"gate": "audio_qa", "ok": not errors, "errors": errors, **info}
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(f"audio_qa: {'PASS' if not errors else 'FAIL'} ({len(errors)} errors; I={I} LUFS, peak={peak} dBFS, LRA={lra})")
    for x in errors[:20]:
        print("  -", x)
    sys.exit(0 if not errors else 1)


if __name__ == "__main__":
    main()
