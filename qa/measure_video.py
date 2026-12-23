#!/usr/bin/env python3
"""Measure actual video & audio specs honestly (no guesses)."""
import argparse
import json
import subprocess
import numpy as np


def ffprobe_info(path: str) -> dict:
    p = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
        capture_output=True, text=True, check=True,
    )
    return json.loads(p.stdout)


def loudnorm_measure(path: str) -> dict:
    p = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    txt = p.stderr
    res = {}
    for line in txt.splitlines():
        s = line.strip()
        if s.startswith("I:") and "LUFS" in s:
            res["lufs"] = float(s.split()[1])
        elif s.startswith("LRA:") and "LU" in s:
            res["lra"] = float(s.split()[1])
        elif s.startswith("Peak:") and "dBFS" in s:
            res["true_peak_db"] = float(s.split()[1])
    return res


def visual_stats(path: str) -> dict:
    # sample 1 frame/sec at small size for brightness, saturation, and rough contrast
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-vf", "fps=1,scale=180:320", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, check=True,
    ).stdout
    arr = np.frombuffer(raw, dtype=np.uint8)
    frame_bytes = 180 * 320 * 3
    if len(arr) < frame_bytes:
        return {}
    n = len(arr) // frame_bytes
    frames = arr[: n * frame_bytes].reshape((n, 320, 180, 3)).astype(np.float32) / 255.0
    lum = 0.2126 * frames[..., 0] + 0.7152 * frames[..., 1] + 0.0722 * frames[..., 2]
    mx = np.max(frames, axis=-1)
    mn = np.min(frames, axis=-1)
    sat = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0.0)
    return {
        "brightness_mean": round(float(np.mean(lum)), 3),
        "saturation_mean": round(float(np.mean(sat)), 3),
        "contrast_std": round(float(np.std(lum)), 3),
        "sampled_frames": int(n),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--label", default="")
    ap.add_argument("--out", default="")
    args = ap.parse_args()

    info = ffprobe_info(args.video)
    vstream = next((s for s in info.get("streams", []) if s["codec_type"] == "video"), {})
    astream = next((s for s in info.get("streams", []) if s["codec_type"] == "audio"), {})
    fmt = info.get("format", {})
    report = {
        "label": args.label or args.video,
        "width": int(vstream.get("width", 0)),
        "height": int(vstream.get("height", 0)),
        "fps": vstream.get("r_frame_rate", ""),
        "duration_s": round(float(fmt.get("duration", 0.0)), 3),
        "size_mb": round(int(fmt.get("size", 0)) / (1024 * 1024), 2),
        "video_codec": vstream.get("codec_name", ""),
        "audio_codec": astream.get("codec_name", ""),
        "audio": loudnorm_measure(args.video),
        "visual": visual_stats(args.video),
    }
    print(json.dumps(report, indent=2))
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)


if __name__ == "__main__":
    main()
