#!/usr/bin/env python3
"""
Builds the 48 kHz stereo soundtrack, word timings, timings.json, shots_qa.json & cues.md
for Lantern Story Studio (30 fps default, -14 LUFS calibrated).
  - Primary voice: free edge-tts (en-US-BrianNeural) with WordBoundary sync.
  - Backup voice: free Kokoro CPU (am_michael).
  - Rich procedural world foley: footsteps by surface (wood/snow/stone), river/ocean waves,
    forest rustling leaves, cozy fireplace crackle, teacup clink, door creak, rain, thunder,
    swing squeak, heartbeat, sparkle shimmer, birds, bell toll, felt piano + cello + strings.
"""
import argparse
import asyncio
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import dsp  # noqa: E402
import instruments as inst  # noqa: E402
import sfx_gen as sg  # noqa: E402

SR = dsp.SR


def felt_piano(f: float, dur: float = 2.6, vel: float = 0.7, r=None) -> np.ndarray:
    if r is None:
        r = dsp.rng(int(f * 100))
    n = dsp.ns(dur)
    t = np.arange(n, dtype=np.float64) / SR
    B = 0.00022
    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)
    for k, amp in [(1, 1.0), (2, 0.42), (3, 0.16), (4, 0.07), (5, 0.03)]:
        fk = f * k * np.sqrt(1.0 + B * k * k)
        if fk > SR * 0.42:
            continue
        tau = max(0.32, (2.2 if f < 260 else 1.5) / (0.65 + 0.45 * k))
        env = np.exp(-t / tau) * (1.0 - np.exp(-t / 0.012))
        ph = r.uniform(0, dsp.TAU)
        out_l += np.sin(dsp.TAU * (fk * 0.9992) * t + ph) * env * amp
        out_r += np.sin(dsp.TAU * (fk * 1.0008) * t + ph + 0.12) * env * amp
    hn = min(n, dsp.ns(0.035))
    ht = np.arange(hn, dtype=np.float64) / SR
    thump = dsp.lp(r.standard_normal(hn), 580.0) * np.exp(-ht / 0.009) * 0.14
    out_l[:hn] += thump
    out_r[:hn] += thump * 0.9
    return dsp.fades(dsp.lp(np.vstack([out_l, out_r]), min(2100.0, max(900.0, f * 4.5))) * vel * 0.36, 0.004, 0.08)


def cello_bass(f: float, dur: float, vel: float = 0.5) -> np.ndarray:
    n = dsp.ns(dur)
    t = np.arange(n, dtype=np.float64) / SR
    ph = dsp.phase(np.full(n, f) * (1.0 + 0.0025 * np.sin(dsp.TAU * 4.7 * t)))
    bow = dsp.lp(0.55 * np.sin(ph) + 0.28 * np.sin(2 * ph + 0.3) + 0.14 * np.sin(3 * ph + 0.9), min(680.0, f * 5.2), order=2)
    env = np.minimum(1.0, t / 0.45) * np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.55))
    return dsp.st(bow * env * vel * 0.28)


def rain_stereo(dur: float, r, intensity: float = 0.6) -> np.ndarray:
    n = dsp.ns(dur)
    l = dsp.bp(dsp.colored(n, r, slope=0.9, lo=120.0), 420.0, 4800.0, order=2)
    rr = dsp.bp(dsp.colored(n, r, slope=0.9, lo=120.0), 420.0, 4800.0, order=2)
    drops = dsp.impulse_train(np.sort(r.uniform(0, dur, int(dur * 30))), dur, r.uniform(0.2, 0.8, int(dur * 30)))[:n]
    d_st = dsp.pan(dsp.bp(drops, 1600, 6200, order=2), 0.15) * 0.14
    return dsp.fades((np.vstack([l, rr]) * 0.16 + d_st) * intensity, 0.35, 0.65)


def distant_thunder(r, dur: float = 4.4) -> np.ndarray:
    n = dsp.ns(dur)
    t = np.arange(n, dtype=np.float64) / SR
    rumble = dsp.lp(dsp.colored(n, r, slope=1.8, lo=24.0), 160.0, order=2)
    crack = dsp.bp(dsp.colored(n, r, slope=0.6, lo=180.0), 220.0, 2200.0, order=2) * np.exp(-t / 0.18) * 0.65
    env = (1.0 - np.exp(-t / 0.08)) * np.exp(-t / 1.55) * (0.72 + 0.28 * np.sin(t * 7.2))
    return dsp.fades(np.vstack([rumble * env + crack, np.roll(rumble, dsp.ns(0.09)) * env + np.roll(crack, dsp.ns(0.03))]) * 0.62, 0.01, 0.45)


def footstep(r, surface: str = "wood") -> np.ndarray:
    n = dsp.ns(0.22)
    t = np.arange(n, dtype=np.float64) / SR
    if surface == "snow":
        return dsp.bp(dsp.colored(n, r, slope=0.5), 1100.0, 4200.0) * np.exp(-t / 0.068) * 0.34
    if surface == "stone":
        return dsp.lp(dsp.colored(n, r, slope=1.0), 920.0) * np.exp(-t / 0.022) * 0.44
    thud = dsp.lp(dsp.colored(n, r, slope=1.2), 260.0) * np.exp(-t / 0.032) * 0.52
    splash = dsp.bp(dsp.colored(n, r, slope=0.5), 900.0, 4800.0) * np.exp(-t / 0.055) * 0.18
    return thud + splash


def hearth_crackle(dur: float, r) -> np.ndarray:
    n = dsp.ns(dur)
    rumble = dsp.lp(dsp.colored(n, r, slope=1.6, lo=40.0), 260.0, order=2) * 0.12
    pops = dsp.impulse_train(np.sort(r.uniform(0, dur, max(3, int(dur * 5.5)))), dur, r.uniform(0.3, 1.0, max(3, int(dur * 5.5))))[:n]
    cr = dsp.bp(pops, 1400, 6800, order=2) * 0.38
    return dsp.fades(dsp.st(rumble + cr), 0.2, 0.35)


def teacup_clink(r) -> np.ndarray:
    n = dsp.ns(0.42)
    t = np.arange(n, dtype=np.float64) / SR
    x = (np.sin(dsp.TAU * 2740 * t) * 0.35 + np.sin(dsp.TAU * 4180 * t) * 0.22) * np.exp(-t / 0.075)
    return dsp.pan(x, 0.12)


def door_creak(r) -> np.ndarray:
    n = dsp.ns(0.85)
    t = np.arange(n, dtype=np.float64) / SR
    f = 220 + 95 * np.sin(t * 5.2)
    ph = dsp.phase(f)
    env = np.sin(np.pi * t / 0.85) * 0.14
    return dsp.pan(dsp.bp(np.sign(np.sin(ph)) * env, 240, 1400, order=2), -0.18)


def sparkle_shimmer(r) -> np.ndarray:
    n = dsp.ns(1.8)
    l = np.zeros(n)
    rr = np.zeros(n)
    for fq, dt in [(1174, 0.0), (1480, 0.09), (1760, 0.18), (2349, 0.28), (2960, 0.42)]:
        i0 = dsp.ns(dt)
        lt = np.arange(n - i0) / SR
        s = np.sin(dsp.TAU * fq * lt) * np.exp(-lt / 0.55) * 0.12
        ps = dsp.pan(s, float(r.uniform(-0.5, 0.5)))
        l[i0:] += ps[0]
        rr[i0:] += ps[1]
    return np.vstack([l, rr])


def heartbeat_pair() -> np.ndarray:
    n = dsp.ns(0.9)
    t = np.arange(n, dtype=np.float64) / SR
    def thump(t0, g):
        lt = np.maximum(0.0, t - t0)
        return (t >= t0) * np.sin(dsp.TAU * (52.0 * np.exp(-lt * 10.0) + 36.0) * lt) * np.exp(-lt * 14.0) * g
    return dsp.lp(dsp.st(thump(0.0, 0.62) + thump(0.26, 0.42)), 180.0, order=2)


def warm_voice_eq(in_path: str, out_path: str):
    chain = ",".join([
        "highpass=f=72",
        "equalizer=f=185:width_type=o:width=1.4:g=1.4",
        "equalizer=f=3200:width_type=o:width=1.2:g=1.6",
        "equalizer=f=6800:width_type=o:width=1.5:g=1.0",
        "acompressor=threshold=-21dB:ratio=2.4:attack=6:release=85",
        "loudnorm=I=-15.5:TP=-1.5:LRA=6",
    ])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", in_path, "-af", chain, "-ar", str(SR), "-ac", "1", out_path], check=True)


async def synth_edge_segment(text: str, voice: str, rate: str, pitch: str, out_mp3: str) -> list[dict]:
    import edge_tts
    words = []
    try:
        comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    except TypeError:
        comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
    with open(out_mp3, "wb") as f:
        async for chunk in comm.stream():
            if chunk.get("type") == "audio":
                f.write(chunk["data"])
            elif chunk.get("type") == "WordBoundary":
                t0 = chunk["offset"] / 1e7
                words.append({"w": chunk["text"], "t0": round(t0, 3), "t1": round(t0 + chunk["duration"] / 1e7, 3)})
    return words


def synth_kokoro_segment(pipe, text: str, voice: str, out_wav: str) -> list[dict]:
    chunks = [np.asarray(a, dtype=np.float32) for _, _, a in pipe(text, voice=voice, speed=0.98) if a is not None and len(a)]
    arr = np.concatenate(chunks) if chunks else np.zeros(2400, dtype=np.float32)
    sf.write(out_wav, arr, 24000)
    dur = len(arr) / 24000.0
    toks = text.split()
    step = dur / max(1, len(toks))
    return [{"w": w, "t0": round(i * step, 3), "t1": round((i + 1) * step, 3)} for i, w in enumerate(toks)]


def trim_edges(wav: np.ndarray, pad_s: float = 0.04) -> tuple[np.ndarray, float]:
    nz = np.where(np.abs(wav) > 0.008)[0]
    if not len(nz):
        return wav, 0.0
    s0 = max(0, int(nz[0]) - int(pad_s * SR))
    s1 = min(len(wav), int(nz[-1]) + int(pad_s * 1.5 * SR))
    return wav[s0:s1], s0 / SR


def build_score(segments: list[dict], total_s: float, title: str) -> tuple[np.ndarray, list[str]]:
    N = dsp.ns(total_s)
    music = np.zeros((2, N), dtype=np.float64)
    sfx = np.zeros((2, N), dtype=np.float64)
    r = dsp.rng(sum(ord(ch) for ch in title) % 99991 + 77)
    cues = [f"# {title} — 48 kHz Emotional Soundtrack\n"]

    def put_s(buf, x, t, g=1.0):
        dsp.place(buf, np.asarray(x, dtype=np.float64), t, g)

    def put_m(buf, x, t, p=0.0, g=1.0):
        dsp.place(buf, dsp.pan(np.asarray(x, dtype=np.float64), p), t, g)

    put_s(sfx, sg.breeze(total_s, r, level=0.09, gust=0.18, bright=780), 0.0, 0.36)

    D_MAJ = [[50, 57, 62, 66], [43, 50, 55, 59], [47, 54, 59, 62], [45, 52, 57, 61]]
    B_MIN = [[47, 54, 59, 62], [43, 50, 55, 59], [40, 47, 52, 55], [42, 49, 54, 57]]

    for seg in segments:
        t0, t1 = float(seg["start"]), float(seg["end"])
        dur = max(0.5, t1 - t0)
        mood = seg.get("mood", "warm")
        world = seg.get("world", "bridge_town")
        sx = seg.get("sfx")

        # Ambient bed per world!
        if world == "harbor_street":
            put_s(sfx, sg.water_bed(dur + 0.5, r, close=0.45), t0, 0.16)
        elif world == "cozy_room":
            put_s(sfx, hearth_crackle(dur + 0.4, r), t0, 0.30)
        elif world == "forest_trail":
            put_s(sfx, sg.breeze(dur + 0.4, r, level=0.14, gust=0.25, bright=1150), t0, 0.28)

        if seg.get("rain"):
            put_s(sfx, rain_stereo(dur + 0.6, r, intensity=0.82 if mood == "climax" else 0.56), max(0.0, t0 - 0.12), 0.60)
        if seg.get("thunder"):
            put_s(sfx, distant_thunder(r, dur=4.2), t0 + min(0.7, dur * 0.2), 0.54)
            cues.append(f"- `{t0:.1f}s` thunder ({seg['id']})")

        if sx == "lantern_chime":
            put_m(sfx, inst.glock(inst.m2f(81), vel=0.52, r=r, dur=2.0), t0 + 0.12, p=-0.15, g=0.22)
        elif sx == "bell_toll":
            for bm, dt in [(62, 0.08), (69, 0.58), (74, 1.12)]:
                put_m(sfx, inst.glock(inst.m2f(bm), vel=0.55, r=r, dur=2.6), t0 + dt, p=0.1 if bm % 2 else -0.1, g=0.25)
        elif sx == "swing":
            put_m(sfx, sg.swing_squeak(r, a=0.7, fwd=True), t0 + 0.6, p=0.25, g=0.16)
            put_m(sfx, sg.swing_squeak(r, a=0.65, fwd=False), t0 + 2.1, p=-0.25, g=0.14)
        elif sx == "heartbeat":
            for hb in np.arange(t0, t1 - 0.5, 1.15):
                put_s(sfx, heartbeat_pair(), float(hb), 0.45)
        elif sx == "teacup_clink":
            put_s(sfx, teacup_clink(r), t0 + 0.4, 0.48)
        elif sx == "door_creak":
            put_s(sfx, door_creak(r), t0 + 0.15, 0.45)
        elif sx == "sparkle":
            put_s(sfx, sparkle_shimmer(r), t0 + 0.25, 0.55)
        elif sx == "whoosh":
            put_s(sfx, dsp.fades(dsp.bp(dsp.colored(dsp.ns(0.5), r, slope=0.5), 320, 2600), 0.08, 0.25), t0 + 0.05, 0.22)
        elif sx in ("footsteps_wood", "footsteps_snow", "footsteps_stone"):
            surf = sx.split("_")[1]
            step_t = 0.34 if seg.get("hero_action") == "run" else 0.52
            for st_t in np.arange(t0 + 0.12, t1 - 0.2, step_t):
                put_m(sfx, footstep(r, surf), float(st_t), p=(0.2 if int(st_t * 3) % 2 else -0.2), g=0.32)
        elif sx == "birds":
            put_m(sfx, sg.bird_chirps(min(dur + 2.0, 9.0), r, density=0.65, kind="sparrow"), t0 + 0.2, p=0.35, g=0.20)
            put_m(sfx, sg.bird_chirps(min(dur + 1.5, 8.0), r, density=0.45, kind="blackbird"), t0 + 1.0, p=-0.35, g=0.16)

        chords = B_MIN if mood == "sad" else D_MAJ
        ch = chords[int(seg["idx"]) % len(chords)]
        pad_vel = 0.26 if mood in ("gentle", "sad") else 0.46 if mood == "hope" else 0.34
        pad_warm = 680.0 if mood == "sad" else 1200.0 if mood in ("joy", "hope") else 860.0
        put_s(music, inst.pad([inst.m2f(m) for m in ch[:3]], dur, vel=pad_vel, r=r, att=0.65, rel=0.85, warm=pad_warm), t0, 0.34)
        put_s(music, cello_bass(inst.m2f(ch[0] - 12), dur + 0.4, vel=0.56 if mood in ("sad", "climax", "hope") else 0.42), t0, 0.36)

        step = 0.44 if mood == "joy" else 1.05 if mood == "sad" else 0.62 if mood in ("tense", "climax") else 0.70
        for k, tt in enumerate(np.arange(t0, t1 - 0.18, step)):
            m = ch[k % len(ch)] + (12 if (mood in ("joy", "hope") and k % 3 == 2) else 0)
            put_s(music, felt_piano(inst.m2f(m), 2.4, vel=0.54, r=r), float(tt), 0.54)

    tail_t = max(0.0, total_s - 3.6)
    for m in [50, 57, 62, 66, 74]:
        put_s(music, felt_piano(inst.m2f(m), 3.5, vel=0.60, r=r), tail_t + (m - 50) * 0.015, 0.48)
    put_m(sfx, sg.bird_chirps(3.4, r, density=0.6, kind="sparrow"), tail_t + 0.4, p=0.2, g=0.18)

    ir = dsp.make_ir(1.05, seed=19, pre=0.016, hf=0.72)
    bed = (music * 0.74 + dsp.convolve_st(music, ir) * 0.32) + sfx * 0.86
    fi, fo = dsp.ns(0.25), dsp.ns(1.2)
    bed[:, :fi] *= np.linspace(0.0, 1.0, fi)
    bed[:, -fo:] *= np.linspace(1.0, 0.0, fo)
    return bed, cues


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--story", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--fps", type=int, default=30)
    args = ap.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    story = json.loads(Path(args.story).read_text(encoding="utf-8"))
    fps = args.fps
    voice_candidates = [story.get("voice", "en-US-BrianNeural")] + list(story.get("voice_fallbacks", ["en-US-GuyNeural"]))
    kokoro_voice = story.get("kokoro_fallback", "am_michael")

    engine_used = "edge-tts"
    active_voice = voice_candidates[0]
    kokoro_pipe = None
    seg_records, voice_chunks, all_words = [], [], []
    cur_t = 0.38

    with tempfile.TemporaryDirectory() as tmp:
        for idx, seg in enumerate(story["segments"]):
            text = seg["text"].strip()
            rate, pitch = seg.get("rate", "+5%"), seg.get("pitch", "-1Hz")
            raw_mp3 = os.path.join(tmp, f"seg_{idx}.mp3")
            raw_wav = os.path.join(tmp, f"seg_{idx}.wav")
            eq_wav = os.path.join(tmp, f"eq_{idx}.wav")
            seg_words = []

            if engine_used == "edge-tts":
                ok = False
                for vc in [active_voice] + [v for v in voice_candidates if v != active_voice]:
                    try:
                        seg_words = asyncio.run(synth_edge_segment(text, vc, rate, pitch, raw_mp3))
                        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw_mp3, "-ar", str(SR), "-ac", "1", raw_wav], check=True)
                        active_voice, ok = vc, True
                        break
                    except Exception as exc:
                        print(f"[WARN] edge-tts ({vc}) seg {idx}: {exc}")
                if not ok:
                    engine_used = "kokoro"
            if engine_used == "kokoro":
                if kokoro_pipe is None:
                    from kokoro import KPipeline
                    kokoro_pipe = KPipeline(lang_code="a")
                seg_words = synth_kokoro_segment(kokoro_pipe, text, kokoro_voice, raw_wav)

            warm_voice_eq(raw_wav, eq_wav)
            wav, _ = sf.read(eq_wav, dtype="float32")
            wav_trim, trim_off = trim_edges(wav)
            dur = len(wav_trim) / SR
            pause = float(seg.get("pause_after", 0.44))
            start_s, end_s = cur_t, cur_t + dur + pause

            rec = dict(seg)
            rec.update({
                "idx": idx,
                "start": round(start_s, 3),
                "spoken_end": round(start_s + dur, 3),
                "end": round(end_s, 3),
                "a": int(round((0.0 if idx == 0 else start_s) * fps)),
                "b": int(round(end_s * fps)),
            })
            seg_records.append(rec)
            voice_chunks.append((start_s, wav_trim))
            for w in seg_words:
                wt0 = max(start_s, start_s + w["t0"] - trim_off)
                all_words.append({"w": w["w"], "t0": round(wt0, 3), "t1": round(max(wt0 + 0.08, start_s + w["t1"] - trim_off), 3), "seg": idx})
            cur_t = end_s

    total_s = round(cur_t + 1.8, 2)
    seg_records[-1]["end"] = total_s
    seg_records[-1]["b"] = int(round(total_s * fps))
    total_frames = seg_records[-1]["b"]
    total_samples = dsp.ns(total_s)

    voice_track = np.zeros(total_samples, dtype=np.float32)
    spoken = 0
    for st, wav in voice_chunks:
        i0, i1 = dsp.ns(st), min(total_samples, dsp.ns(st) + len(wav))
        if i1 > i0:
            voice_track[i0:i1] += wav[: i1 - i0]
            spoken += i1 - i0

    bed, cues = build_score(seg_records, total_s, story.get("title", "Lantern Story"))
    win = max(1, int(0.05 * SR))
    env_raw = np.convolve(np.abs(voice_track), np.ones(win, dtype=np.float32) / win, mode="same")
    step = 64
    ctrl = np.empty((total_samples + step - 1) // step, dtype=np.float32)
    cur = 1.0
    rel_c, att_c = np.exp(-1.0 / (0.28 * SR)) ** step, np.exp(-1.0 / (0.025 * SR)) ** step
    for ci in range(len(ctrl)):
        tgt = 0.44 if env_raw[ci * step] > 0.016 else 1.0
        cur = (att_c if tgt < cur else rel_c) * cur + (1.0 - (att_c if tgt < cur else rel_c)) * tgt
        ctrl[ci] = cur
    duck = np.interp(np.arange(total_samples), np.arange(len(ctrl)) * step, ctrl).astype(np.float64)

    bed_norm = dsp.norm_to(bed, -19.5, mode="integrated") if np.max(np.abs(bed)) > 1e-6 else bed
    mix_st = np.vstack([voice_track, voice_track]) * 1.02 + bed_norm * duck

    raw_p = os.path.join(args.out_dir, "audio_raw.wav")
    final_p = os.path.join(args.out_dir, "audio.wav")
    sf.write(raw_p, np.clip(mix_st.T, -0.99, 0.99).astype(np.float32), SR)

    chain = "alimiter=limit=0.92:attack=4:release=55,loudnorm=I=-13.8:TP=-1.2:LRA=4"
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", raw_p, "-af", f"{chain}:print_format=json", "-f", "null", "-"], capture_output=True, text=True, check=True)
    stats = json.loads(p.stderr[p.stderr.rfind("{") : p.stderr.rfind("}") + 1])
    ln2 = f"alimiter=limit=0.92:attack=4:release=55,loudnorm=I=-13.8:TP=-1.2:LRA=4:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:offset={stats['target_offset']}:linear=true"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw_p, "-af", ln2, "-ar", str(SR), "-ac", "2", final_p], check=True)
    os.unlink(raw_p)

    timings = {
        "id": story["id"],
        "title": story["title"],
        "kicker": story.get("kicker", "IN THIS TOWN"),
        "premise": story.get("premise", ""),
        "cast": story["cast"],
        "voice_engine": engine_used,
        "voice_name": active_voice if engine_used == "edge-tts" else kokoro_voice,
        "fps": fps,
        "duration": total_s,
        "total_frames": total_frames,
        "voice_coverage_pct": round(spoken / max(1, total_samples) * 100.0, 1),
        "word_count": len(all_words),
        "segments": seg_records,
        "words": all_words,
    }
    Path(os.path.join(args.out_dir, "timings.json")).write_text(json.dumps(timings, indent=2), encoding="utf-8")
    xfades = [[max(0, seg_records[i]["a"] - 6), seg_records[i]["a"] + 6] for i in range(1, len(seg_records)) if seg_records[i]["world"] != seg_records[i - 1]["world"] or seg_records[i]["light"] != seg_records[i - 1]["light"]]
    Path(os.path.join(args.out_dir, "shots_qa.json")).write_text(json.dumps({"shots": [{"id": i + 1, "a": s["a"], "b": s["b"]} for i, s in enumerate(seg_records)], "xfade": xfades}, indent=2), encoding="utf-8")
    Path(os.path.join(args.out_dir, "cues.md")).write_text("\n".join(cues) + f"\n\nDuration: {total_s:.2f}s ({total_frames}f @ {fps}fps)\n", encoding="utf-8")
    print(f"DONE {final_p}: {total_s:.2f}s ({total_frames}f @ {fps}fps), {len(all_words)} words, engine={engine_used}")


if __name__ == "__main__":
    main()
