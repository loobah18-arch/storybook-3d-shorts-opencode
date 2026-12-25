#!/usr/bin/env python3
"""
Builds the 48 kHz stereo soundtrack, shared word-level timings, timings.json, shots_qa.json & cues.md
for Lantern Story Studio (30 fps default, -14 LUFS calibrated).
  - Free edge-tts multi-voice cast (narrator en-US-BrianNeural, distinct partner/third voices) with Kokoro fallbacks.
  - Pre-TTS sanitizer: duplicate words, numbers/punctuation, homographs (read -> red, tear, wind, live).
  - 7-beat dynamic score arc + action-synced diegetic SFX; outdoor weather/birds hard-disabled indoors.
  - 2-4 s sub-shots stored in timings.json; per-frame voice amplitude for audio-driven lip sync.
"""
import argparse
import asyncio
import json
import os
import re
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
from sanitizer import sanitize_for_tts  # noqa: E402

SR = dsp.SR
MANIFEST = json.loads((HERE.parent / "studio" / "manifest.json").read_text(encoding="utf-8"))
VALID_PRESETS = list(MANIFEST["shot_presets"])
HOMO_REV = {"red": "read", "lyve": "live", "liv": "live", "wynd": "wind", "tare": "tear", "teer": "tear"}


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


def door_knock(r) -> np.ndarray:
    n = dsp.ns(1.1)
    out = np.zeros(n)
    for dt in (0.0, 0.24, 0.48):
        m = dsp.ns(0.16)
        t = np.arange(m, dtype=np.float64) / SR
        hit = dsp.bp(dsp.colored(m, r, slope=1.1), 160.0, 1300.0, order=2) * np.exp(-t / 0.035) * 0.8
        i0 = dsp.ns(dt)
        out[i0:i0 + m] += hit[: max(0, n - i0)]
    return dsp.pan(out, 0.18)


def thud(r) -> np.ndarray:
    n = dsp.ns(0.5)
    t = np.arange(n, dtype=np.float64) / SR
    return dsp.pan(dsp.lp(dsp.colored(n, r, slope=1.4), 190.0, order=2) * np.exp(-t / 0.09) * 0.9, 0.0)


def wind_gust(r, dur: float = 1.8) -> np.ndarray:
    n = dsp.ns(dur)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.4
    return dsp.st(dsp.bp(dsp.colored(n, r, slope=0.8), 220.0, 1900.0, order=2) * env * 0.42)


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


def restore_display_words(words: list[dict], original: str, sanitized: str) -> list[dict]:
    """Map TTS word boundaries back to the original on-screen words (read, not red)."""
    orig_toks = re.findall(r"[A-Za-z0-9]+(?:'[A-Za-z]+)?|&", original)
    if len(orig_toks) == len(words):
        for w, ot in zip(words, orig_toks):
            if ot == "&":
                continue
            sw = re.sub(r"[^A-Za-z0-9']", "", w["w"]).lower()
            if sw == ot.lower() or HOMO_REV.get(sw) == ot.lower():
                w["w"] = ot
        return words
    for w in words:
        low = re.sub(r"[^A-Za-z']", "", w["w"]).lower()
        if low in HOMO_REV and re.search(r"\b" + HOMO_REV[low] + r"\b", original, re.I):
            w["w"] = HOMO_REV[low]
    return words


def seg_voice_plan(story: dict, seg: dict):
    speaker = seg.get("speaker", "narrator")
    voices = MANIFEST["voices"]
    cast = story.get("cast", {})
    if speaker in ("partner", "third"):
        gender = (cast.get(speaker) or {}).get("gender", "male")
        vp = voices[speaker]
        primary = vp["edge_female"] if gender == "female" else vp["edge_male"]
        fallbacks = vp.get("edge_fallbacks", ["en-US-GuyNeural"])
        kokoro = vp["kokoro_female"] if gender == "female" else vp["kokoro_male"]
        return [primary] + [v for v in fallbacks if v != primary], kokoro
    narr = voices["narrator"]
    primary = story.get("voice", narr["edge"])
    fallbacks = list(story.get("voice_fallbacks", narr["edge_fallbacks"]))
    kokoro = story.get("kokoro_fallback", narr["kokoro"])
    return [primary] + [v for v in fallbacks if v != primary], kokoro


QUOTE_PAT = re.compile(r'"[^"]{1,400}"|“[^”]{1,400}”')
SPEECH_VERB = r"(?:said|says|asked|asks|whispered|whispers|shouted|shouts|murmured|murmurs|replied|replies|called|calls|answered|answers|told|tells|laughed|laughs|cried|cries|yelled|yells|snapped|snaps|added|adds|teased|teases|sighed|sighs|saying|muttered|mutters|breathed|exclaiming|exclaimed|calling)"
FIRST_PERSON_ATTR = re.compile(r"\bi\s+" + SPEECH_VERB + r"\b")


def split_quote_parts(text: str) -> list[dict]:
    """Split a beat into narration and quoted-dialogue spans with source offsets."""
    out, pos = [], 0
    for m in QUOTE_PAT.finditer(text):
        if m.start() > pos and text[pos:m.start()].strip():
            out.append({"text": text[pos:m.start()].strip().rstrip(".,;:"), "is_quote": False, "start": pos, "end": m.start()})
        out.append({"text": m.group(0).strip(), "is_quote": True, "start": m.start(), "end": m.end()})
        pos = m.end()
    if pos < len(text) and text[pos:].strip():
        out.append({"text": text[pos:].strip().lstrip(".,;: "), "is_quote": False, "start": pos, "end": len(text)})
    return out


def _local_quote_ctx(text: str, qs: int, qe: int) -> tuple[str, str]:
    before = text[:qs]
    for cut in re.finditer(r"[.!?]\s+", before):
        before = before[cut.end():]
    before = QUOTE_PAT.sub(" ", before).lower()[-220:]
    after = text[qe:qe + 55]
    end = re.search(r"[.!?]", after)
    after = (after[:end.start()] if end else after).lower()
    return before, after


def _attr_dist(before: str, after: str, ident_pat: str, name: str = "", gender: str = "", others: list[str] | None = None) -> float | None:
    best = None
    if name:
        pat = r"\b" + re.escape(name) + r"\b(?![’']s)"
        for m in re.finditer(pat, before):
            d = len(before) - m.end()
            if d <= 45:
                best = d if best is None else min(best, d)
        for m in re.finditer(pat, after):
            if m.start() <= 45:
                best = m.start() if best is None else min(best, m.start())
    if gender in ("male", "female"):
        pro = "he" if gender == "male" else "she"
        for m in re.finditer(r"\b" + pro + r"\b(?:\s+[a-z']+){0,3}\s+" + SPEECH_VERB + r"\b", before):
            d = len(before) - m.end()
            best = d if best is None else min(best, d)
        for m in re.finditer(r"\b" + SPEECH_VERB + r"\b\s+" + pro + r"\b", before):
            d = len(before) - m.end()
            best = d if best is None else min(best, d)
        for m in re.finditer(r"(?:\b" + pro + r"\b(?:\s+[a-z']+){0,2}\s+" + SPEECH_VERB + r"\b|\b" + SPEECH_VERB + r"\b\s+" + pro + r"\b)(?=\s*[,.;:!?]|\s*$)", after):
            best = m.start() if best is None else min(best, m.start())
        # Same-subject participial tag: "she tucked it away, saying, "...""
        for m in re.finditer(r"\b" + pro + r"\b[^.!?;]{0,90},\s*(?:saying|whispering|shouting|asking|exclaiming|muttering|breathing)\b", before):
            best = m.start() if best is None else min(best, m.start())
    if ident_pat == "hero":
        # First-person speaker: 'I ... shouted, "..."' or '"..." I said.'
        verbs_b = list(re.finditer(r"\b" + SPEECH_VERB + r"\b", before))
        if verbs_b:
            vb = verbs_b[-1]
            subjs = list(re.finditer(r"\bi\b", before[:vb.start()]))
            alt = "|".join(re.escape(x) + r"(?![’']s)" for x in (others or []) if x)
            other_subj = r"\b(?:he|she" + (("|" + alt) if alt else "") + r")\b"
            if subjs and not re.search(other_subj, before[subjs[-1].end():vb.start()]):
                d = len(before) - vb.end()
                best = d if best is None else min(best, d)
        m = re.search(r"^\s*,?\s*(?:and\s+)?(?:i\s+" + SPEECH_VERB + r"|" + SPEECH_VERB + r"\s+i)\b(?=\s*[,.;:!?]|\s*$)", after)
        if m:
            best = m.start() if best is None else min(best, m.start())
    return best


def quote_role(text: str, qs: int, qe: int, cast: dict, seg_speaker: str) -> str:
    """Attribute a quoted span using its own sentence only; narration always stays narrator."""
    before, after = _local_quote_ctx(text, qs, qe)
    cands: list[tuple[float, str]] = []
    side_names = [str((cast.get(r) or {}).get("name") or "").strip().lower() for r in ("partner", "third")]
    dh = _attr_dist(before, after, "hero", others=side_names)
    if dh is not None:
        cands.append((dh, "hero"))
    for role in ("partner", "third"):
        info = cast.get(role) or {}
        d = _attr_dist(before, after, role, (info.get("name") or "").strip().lower(), (info.get("gender") or "").lower())
        if d is not None:
            cands.append((d, role))
    if cands:
        cands.sort(key=lambda x: (x[0], 0 if x[1] != "hero" else 1))
        return cands[0][1]
    # No sentence-local attribution: trust a beat-level side tag for real dialogue
    # (speech verb nearby or a multi-word quote), not a one-word quoted term.
    quote = text[qs:qe].strip('"“”')
    is_dialogue = bool(re.search(r"\b" + SPEECH_VERB + r"\b", before + " " + after)) or len(quote.split()) >= 2
    if seg_speaker in ("partner", "third") and is_dialogue:
        return seg_speaker
    return "hero"


def speech_parts(story: dict, seg: dict) -> list[dict]:
    text = (seg.get("text") or "").strip()
    cast = story.get("cast", {})
    seg_speaker = seg.get("speaker", "narrator")
    parts = []
    for p in split_quote_parts(text):
        if p["is_quote"]:
            role = quote_role(text, p["start"], p["end"], cast, seg_speaker)
            parts.append({"text": p["text"], "speaker": role})
        else:
            # Strict POV: all narration is spoken by the narrator/hero voice, never a side character.
            parts.append({"text": p["text"], "speaker": "narrator"})
    return [p for p in parts if re.search(r"[A-Za-z]", p["text"])]


def _synth_piece(text: str, edge_cands: list[str], kokoro_voice: str, voice_state: dict, tmp: str, tag: str, rate: str, pitch: str):
    raw_mp3 = os.path.join(tmp, f"{tag}.mp3")
    raw_wav = os.path.join(tmp, f"{tag}.wav")
    eq_wav = os.path.join(tmp, f"{tag}_eq.wav")
    used_engine, used_voice, ok, words = "edge-tts", edge_cands[0], False, []
    for vc in edge_cands:
        try:
            words = asyncio.run(synth_edge_segment(text, vc, rate, pitch, raw_mp3))
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw_mp3, "-ar", str(SR), "-ac", "1", raw_wav], check=True)
            used_voice, ok = vc, True
            break
        except Exception as exc:
            print(f"[WARN] edge-tts ({vc}) {tag}: {exc}")
    if not ok:
        try:
            if voice_state.get("pipe") is None:
                from kokoro import KPipeline
                voice_state["pipe"] = KPipeline(lang_code="a")
            words = synth_kokoro_segment(voice_state["pipe"], text, kokoro_voice, raw_wav)
            used_engine, used_voice = "kokoro", kokoro_voice
        except Exception as exc:
            raise RuntimeError(f"All TTS engines failed on {tag}: {exc}") from exc
    warm_voice_eq(raw_wav, eq_wav)
    wav, _ = sf.read(eq_wav, dtype="float32")
    wav_trim, trim_off = trim_edges(wav)
    return wav_trim, trim_off, words, used_engine, used_voice


def pick_subshot_presets(seg: dict) -> list[str]:
    actions = [seg.get("hero_action", "idle"), seg.get("partner_action", "idle"), seg.get("third_action", "idle")]
    motion = any(a in ("walk", "walk_stairs", "run", "run_urgent") for a in actions)
    prop = any(seg.get(k) for k in ("hero_prop", "partner_prop", "third_prop"))
    who = seg.get("who", "duo")
    scene = seg.get("scene", "")
    light = seg.get("light", "day")
    mood = seg.get("mood", "warm")
    if seg.get("shot_preset") in VALID_PRESETS:
        primary = seg["shot_preset"]
    elif light == "sunrise":
        primary = "high_angle_sunrise_pullback"
    elif any(a == "push_door_open" for a in actions):
        primary = "door_threshold_reveal"
    elif motion:
        primary = "tracking_motion"
    elif who in ("duo", "crowd", "hero_third", "partner_third"):
        primary = "two_shot_height_contrast"
    elif scene.endswith("_cu") or seg.get("actor") in ("partner", "third"):
        primary = "emotional_closeup"
    elif prop:
        primary = "macro_prop_insert"
    elif scene in ("lighthouse_view", "river_view", "tower_balcony"):
        primary = "low_angle_sky"
    else:
        primary = "establishing_wide"
    if prop and primary not in ("macro_prop_insert", "door_threshold_reveal"):
        secondary = "macro_prop_insert"
    elif who in ("duo", "crowd", "hero_third", "partner_third") and primary != "over_shoulder":
        secondary = "over_shoulder" if mood in ("sad", "tense", "climax", "hope") else "two_shot_height_contrast"
    elif motion:
        secondary = "emotional_closeup"
    elif mood in ("sad", "tense", "climax"):
        secondary = "emotional_closeup"
    elif light in ("golden", "sunrise"):
        secondary = "low_angle_sky" if scene in ("lighthouse_view", "river_view", "tower_balcony", "harbor_wide", "sunrise_wide") else "establishing_wide"
    else:
        secondary = "over_shoulder"
    return [primary, secondary]


def build_subshots(seg_records: list[dict], fps: int) -> int:
    total = 0
    for seg in seg_records:
        dur = max(0.5, seg["end"] - seg["start"])
        n = max(1, min(4, int(round(dur / 3.0))))
        if dur / n > 4.0:
            n += 1
        if dur / n < 1.8 and n > 1:
            n -= 1
        presets = pick_subshot_presets(seg)
        subs = []
        for k in range(n):
            u0, u1 = k / n, (k + 1) / n
            subs.append({
                "index": k,
                "preset": presets[k % len(presets)] if k > 0 else presets[0],
                "u0": round(u0, 4),
                "u1": round(u1, 4),
                "start": round(seg["start"] + u0 * dur, 3),
                "end": round(seg["start"] + u1 * dur, 3) if k < n - 1 else seg["end"],
            })
        seg["sub_shots"] = subs
        seg["shot_preset"] = subs[0]["preset"]
        total += n
    return total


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

    put_s(sfx, sg.breeze(total_s, r, level=0.08, gust=0.16, bright=780), 0.0, 0.30)

    D_MAJ = [[50, 57, 62, 66], [43, 50, 55, 59], [47, 54, 59, 62], [45, 52, 57, 61]]
    B_MIN = [[47, 54, 59, 62], [43, 50, 55, 59], [40, 47, 52, 55], [42, 49, 54, 57]]
    # 7-beat dynamic arc: pad/piano/cello/density scale per arc beat.
    ARC_DYN = {
        1: {"pad": 0.72, "piano": 0.78, "cello": 0.78, "step": 0.78},
        2: {"pad": 0.95, "piano": 1.05, "cello": 0.92, "step": 0.56},
        3: {"pad": 0.88, "piano": 0.92, "cello": 0.94, "step": 0.66},
        4: {"pad": 0.72, "piano": 0.70, "cello": 0.86, "step": 1.15},
        5: {"pad": 0.82, "piano": 0.94, "cello": 0.82, "step": 0.72},
        6: {"pad": 1.12, "piano": 0.92, "cello": 1.18, "step": 0.52},
        7: {"pad": 1.18, "piano": 1.12, "cello": 1.12, "step": 0.60},
    }

    for seg in segments:
        t0, t1 = float(seg["start"]), float(seg["end"])
        dur = max(0.5, t1 - t0)
        mood = seg.get("mood", "warm")
        world = seg.get("world", "bridge_town")
        scene = seg.get("scene", "")
        light = seg.get("light", "day")
        beat = int(seg.get("beat") or seg.get("act") or 1)
        arc = ARC_DYN.get(max(1, min(7, beat)), ARC_DYN[1])
        indoor = world == "cozy_room"
        weather = seg.get("weather", "clear")
        sx = seg.get("sfx")
        text_low = (seg.get("text") or "").lower()
        actions = [seg.get("hero_action", "idle"), seg.get("partner_action", "idle"), seg.get("third_action", "idle")]

        # Ambient bed per world (outdoor weather/bird beds only outside)
        if world == "harbor_street":
            put_s(sfx, sg.water_bed(dur + 0.5, r, close=0.45), t0, 0.16)
        elif indoor:
            put_s(sfx, hearth_crackle(dur + 0.4, r), t0, 0.30)
        elif world == "forest_trail":
            put_s(sfx, sg.breeze(dur + 0.4, r, level=0.14, gust=0.25, bright=1150), t0, 0.26)
        else:
            put_s(sfx, sg.breeze(dur + 0.4, r, level=0.07, gust=0.14, bright=820), t0, 0.18)

        # Outdoor weather audio is hard-disabled in the cozy room.
        if not indoor and (seg.get("rain") or weather == "rain") and light not in ("sunrise",):
            put_s(sfx, rain_stereo(dur + 0.6, r, intensity=0.82 if mood == "climax" else 0.56), max(0.0, t0 - 0.12), 0.58)
            cues.append(f"- `{t0:.1f}s` rain bed ({seg['id']})")
        if not indoor and seg.get("thunder"):
            put_s(sfx, distant_thunder(r, dur=4.2), t0 + min(0.7, dur * 0.2), 0.54)
            cues.append(f"- `{t0:.1f}s` thunder ({seg['id']})")
        if not indoor and (light == "storm" or beat == 6):
            put_s(sfx, wind_gust(r, min(2.2, dur + 0.4)), t0 + 0.05, 0.26)
        elif not indoor and re.search(r"\bwind|gust|breeze\b", text_low):
            put_s(sfx, wind_gust(r, min(1.8, dur)), t0 + 0.1, 0.20)

        # Action-synced diegetic SFX
        if any(a == "push_door_open" for a in actions) or "push_door_open" == sx:
            put_s(sfx, door_creak(r), t0 + 0.18, 0.46)
            put_s(sfx, thud(r), t0 + 0.72, 0.26)
            cues.append(f"- `{t0 + 0.2:.1f}s` door creak ({seg['id']})")
        if re.search(r"\bknock(?:ed|s|ing)?\b", text_low):
            put_s(sfx, door_knock(r), t0 + 0.2, 0.42)
            cues.append(f"- `{t0 + 0.2:.1f}s` knock ({seg['id']})")
        if re.search(r"\b(thud|slam(?:med)?|dropped|fell|falling|collapsed)\b", text_low):
            put_s(sfx, thud(r), t0 + min(0.9, dur * 0.45), 0.32)
        if any(a in ("hand_hold", "hug_embrace", "lean_comfort_or_kiss") for a in actions):
            put_m(sfx, inst.glock(inst.m2f(76), vel=0.32, r=r, dur=1.8), t0 + 0.25, p=0.1, g=0.14)
        if any(a in ("cry_sit", "cry_kneel_or_hunch", "sit_wall_slump") for a in actions) or mood == "sad":
            put_s(sfx, heartbeat_pair(), t0 + 0.5, 0.24)
        elif beat == 6 and not indoor:
            for hb in np.arange(t0, t1 - 0.5, 1.15):
                put_s(sfx, heartbeat_pair(), float(hb), 0.26)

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
                put_s(sfx, heartbeat_pair(), float(hb), 0.35)
        elif sx == "teacup_clink":
            put_s(sfx, teacup_clink(r), t0 + 0.4, 0.48)
        elif sx == "door_creak":
            put_s(sfx, door_creak(r), t0 + 0.15, 0.45)
        elif sx == "door_knock":
            put_s(sfx, door_knock(r), t0 + 0.15, 0.45)
        elif sx == "thud":
            put_s(sfx, thud(r), t0 + 0.2, 0.42)
        elif sx == "wind_gust":
            put_s(sfx, wind_gust(r, min(2.0, dur)), t0 + 0.1, 0.3)
        elif sx == "chime":
            put_m(sfx, inst.glock(inst.m2f(83), vel=0.48, r=r, dur=1.8), t0 + 0.15, p=0.2, g=0.2)
        elif sx == "sparkle":
            put_s(sfx, sparkle_shimmer(r), t0 + 0.25, 0.5)
        elif sx == "whoosh":
            put_s(sfx, dsp.fades(dsp.bp(dsp.colored(dsp.ns(0.5), r, slope=0.5), 320, 2600), 0.08, 0.25), t0 + 0.05, 0.22)
        elif sx in ("footsteps_wood", "footsteps_snow", "footsteps_stone"):
            surf = sx.split("_")[1]
            step_t = 0.32 if any(a in ("run", "run_urgent") for a in actions) else 0.52
            for st_t in np.arange(t0 + 0.12, t1 - 0.2, step_t):
                put_m(sfx, footstep(r, surf), float(st_t), p=(0.2 if int(st_t * 3) % 2 else -0.2), g=0.32)
        elif sx == "birds":
            if not indoor and weather != "rain" and light not in ("storm", "dusk"):
                put_m(sfx, sg.bird_chirps(min(dur + 2.0, 9.0), r, density=0.65, kind="sparrow"), t0 + 0.2, p=0.35, g=0.18)
                put_m(sfx, sg.bird_chirps(min(dur + 1.5, 8.0), r, density=0.45, kind="blackbird"), t0 + 1.0, p=-0.35, g=0.14)
        elif sx == "paper_boat":
            put_s(sfx, sg.whoosh(0.5, r, peak=0.25, f_lo=380, f_hi=1900), t0 + 0.2, 0.2)
        elif sx == "rain" and not indoor:
            put_s(sfx, rain_stereo(dur, r, intensity=0.5), t0, 0.42)
        elif sx == "waves":
            put_s(sfx, sg.water_bed(dur + 0.4, r, close=0.5), t0, 0.14)
        elif sx == "forest_leaves" and not indoor:
            put_s(sfx, sg.breeze(dur + 0.4, r, level=0.12, gust=0.2, bright=1100), t0, 0.16)
        elif sx == "hearth_crackle" and indoor:
            pass

        # Action-based surface footsteps (walk/run) even when no explicit sfx cue was set
        motion_actions = [a for a in actions if a in ("walk", "walk_stairs", "run", "run_urgent")]
        if motion_actions and sx not in ("footsteps_wood", "footsteps_snow", "footsteps_stone"):
            surf = "snow" if weather == "snow" or light == "snowy" else "wood" if world in ("bridge_town", "cozy_room") else "stone"
            fast = any(a in ("run", "run_urgent") for a in motion_actions)
            step_t = 0.32 if fast else 0.52
            for st_t in np.arange(t0 + 0.12, t1 - 0.2, step_t):
                put_m(sfx, footstep(r, surf), float(st_t), p=(0.2 if int(st_t * 3) % 2 else -0.2), g=0.28 if surf != "snow" else 0.22)

        chords = B_MIN if mood in ("sad", "tense") else D_MAJ
        ch = chords[int(seg.get("idx", 0)) % len(chords)]
        pad_vel = (0.26 if mood in ("gentle", "sad") else 0.46 if mood == "hope" else 0.34) * arc["pad"]
        pad_warm = 680.0 if mood == "sad" else 1200.0 if mood in ("joy", "hope") else 860.0
        put_s(music, inst.pad([inst.m2f(m) for m in ch[:3]], dur, vel=pad_vel, r=r, att=0.65, rel=0.85, warm=pad_warm), t0, 0.34)
        put_s(music, cello_bass(inst.m2f(ch[0] - 12), dur + 0.4, vel=(0.56 if mood in ("sad", "climax", "hope") else 0.42) * arc["cello"]), t0, 0.36)

        step = (0.44 if mood == "joy" else 1.05 if mood == "sad" else 0.62 if mood in ("tense", "climax") else 0.70) * arc["step"]
        for k, tt in enumerate(np.arange(t0, t1 - 0.18, step)):
            m = ch[k % len(ch)] + (12 if (mood in ("joy", "hope") and k % 3 == 2) else 0)
            put_s(music, felt_piano(inst.m2f(m), 2.4, vel=0.54 * arc["piano"], r=r), float(tt), 0.54)
        if beat == 7:
            for k, m in enumerate([ch[0] + 12, ch[2] + 12, ch[3] + 12]):
                put_m(music, inst.glock(inst.m2f(m), vel=0.32, r=r, dur=2.6), t0 + 0.3 + k * 0.42, p=-0.2 + k * 0.2, g=0.12)

    tail_t = max(0.0, total_s - 3.6)
    for m in [50, 57, 62, 66, 74]:
        put_s(music, felt_piano(inst.m2f(m), 3.5, vel=0.60, r=r), tail_t + (m - 50) * 0.015, 0.48)
    last_world = segments[-1].get("world", "bridge_town") if segments else "bridge_town"
    last_weather = segments[-1].get("weather", "clear") if segments else "clear"
    last_light = segments[-1].get("light", "sunrise") if segments else "sunrise"
    if last_world != "cozy_room" and last_weather not in ("rain", "snow", "fog") and last_light != "storm":
        put_m(sfx, sg.bird_chirps(3.4, r, density=0.6, kind="sparrow"), tail_t + 0.4, p=0.2, g=0.16)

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

    voice_state = {"pipe": None}
    engines_used = set()
    voices_used = set()
    seg_records, voice_chunks, all_words = [], [], []
    cur_t = 0.38

    with tempfile.TemporaryDirectory() as tmp:
        for idx, seg in enumerate(story["segments"]):
            original = seg["text"].strip()
            speaker = seg.get("speaker", "narrator")
            rate, pitch = seg.get("rate", "+5%"), seg.get("pitch", "-1Hz")
            parts = speech_parts(story, seg)
            seg_chunks, seg_words = [], []
            seg_voices, seg_engines, seg_tts = set(), set(), []
            cursor_s = 0.0
            for pi, part in enumerate(parts):
                text = sanitize_for_tts(part["text"])
                if not text:
                    continue
                edge_candidates, kokoro_voice = seg_voice_plan(story, {"speaker": part["speaker"]})
                wav_trim, trim_off, words, ue, uv = _synth_piece(
                    text, edge_candidates, kokoro_voice, voice_state, tmp, f"seg_{idx}_{pi}", rate, pitch,
                )
                words = restore_display_words(words, part["text"], text)
                if seg_chunks:
                    gap = np.zeros(int(0.10 * SR), dtype=np.float32)
                    seg_chunks.append(gap)
                    cursor_s += len(gap) / SR
                seg_chunks.append(wav_trim)
                for w in words:
                    wt0 = max(0.0, cursor_s + w["t0"] - trim_off)
                    wt1 = max(wt0 + 0.08, cursor_s + w["t1"] - trim_off)
                    seg_words.append({"w": w["w"], "t0": wt0, "t1": wt1, "speaker": part["speaker"]})
                cursor_s += len(wav_trim) / SR
                seg_voices.add(uv)
                seg_engines.add(ue)
                seg_tts.append(text)
            if not seg_chunks:
                raise RuntimeError(f"Segment {idx} has no speakable text")
            seg_wav = np.concatenate(seg_chunks)
            dur = len(seg_wav) / SR
            pause = max(0.25, min(0.70, float(seg.get("pauseAfterMs", 450)) / 1000.0))
            start_s, end_s = cur_t, cur_t + dur + pause
            seg_voices_used = sorted(seg_voices)
            rec = dict(seg)
            rec.update({
                "idx": idx,
                "start": round(start_s, 3),
                "spoken_end": round(start_s + dur, 3),
                "end": round(end_s, 3),
                "a": int(round((0.0 if idx == 0 else start_s) * fps)),
                "b": int(round(end_s * fps)),
                "pause_after": round(pause, 3),
                "pauseAfterMs": int(round(pause * 1000)),
                "speaker": speaker,
                "voice": seg_voices_used[0] if len(seg_voices_used) == 1 else "multi-voice",
                "voices_in_segment": seg_voices_used,
                "voice_engine": sorted(seg_engines)[0] if len(seg_engines) == 1 else "mixed",
                "tts_text": " ".join(seg_tts),
            })
            engines_used.update(seg_engines)
            voices_used.update(seg_voices)
            seg_records.append(rec)
            voice_chunks.append((start_s, seg_wav))
            for w in seg_words:
                wt0_g = max(start_s, start_s + w["t0"])
                wt1_g = max(wt0_g + 0.08, start_s + w["t1"])
                all_words.append({
                    "w": w["w"], "t0": round(wt0_g, 3), "t1": round(wt1_g, 3),
                    "seg": idx, "speaker": w["speaker"],
                })
            cur_t = end_s

    total_s = round(cur_t + 1.8, 2)
    seg_records[-1]["end"] = total_s
    seg_records[-1]["b"] = int(round(total_s * fps))
    total_frames = seg_records[-1]["b"]
    total_samples = dsp.ns(total_s)
    shot_count = build_subshots(seg_records, fps)

    voice_track = np.zeros(total_samples, dtype=np.float32)
    spoken = 0
    for st, wav in voice_chunks:
        i0, i1 = dsp.ns(st), min(total_samples, dsp.ns(st) + len(wav))
        if i1 > i0:
            voice_track[i0:i1] += wav[: i1 - i0]
            spoken += i1 - i0

    # Per-frame voice amplitude for audio-driven mouths (0..1)
    amp = []
    win_amp = max(1, int(0.045 * SR))
    for f in range(total_frames):
        s0 = min(total_samples, int(f * SR / fps))
        s1 = min(total_samples, max(s0 + 1, int((f + 1) * SR / fps)))
        chunk = np.abs(voice_track[s0:s1])
        rms = float(np.sqrt(np.mean(chunk * chunk))) if len(chunk) else 0.0
        amp.append(round(max(0.0, min(1.0, rms / 0.10)), 3))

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

    chain = "alimiter=limit=0.92:attack=4:release=55,loudnorm=I=-14.0:TP=-1.2:LRA=4"
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", raw_p, "-af", f"{chain}:print_format=json", "-f", "null", "-"], capture_output=True, text=True, check=True)
    stats = json.loads(p.stderr[p.stderr.rfind("{") : p.stderr.rfind("}") + 1])
    ln2 = f"alimiter=limit=0.92:attack=4:release=55,loudnorm=I=-14.0:TP=-1.2:LRA=4:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:offset={stats['target_offset']}:linear=true"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw_p, "-af", ln2, "-ar", str(SR), "-ac", "2", final_p], check=True)
    os.unlink(raw_p)

    timings = {
        "id": story["id"],
        "schema_version": 2,
        "title": story["title"],
        "kicker": story.get("kicker", "IN THIS TOWN"),
        "premise": story.get("premise", ""),
        "cast": story["cast"],
        "voice_engine": "kokoro" if engines_used == {"kokoro"} else "edge-tts",
        "voice_name": sorted(voices_used)[0] if len(voices_used) == 1 else "multi-voice",
        "voices_used": sorted(voices_used),
        "fps": fps,
        "duration": total_s,
        "total_frames": total_frames,
        "voice_coverage_pct": round(spoken / max(1, total_samples) * 100.0, 1),
        "word_count": len(all_words),
        "shot_count": shot_count,
        "segments": seg_records,
        "words": all_words,
        "amp": amp,
    }
    Path(os.path.join(args.out_dir, "timings.json")).write_text(json.dumps(timings, indent=2), encoding="utf-8")
    Path(os.path.join(args.out_dir, "words.json")).write_text(json.dumps({
        "fps": fps, "duration": total_s, "total_frames": total_frames,
        "words": all_words, "amp": amp,
    }, indent=2), encoding="utf-8")
    xfades = [[max(0, seg_records[i]["a"] - 6), seg_records[i]["a"] + 6] for i in range(1, len(seg_records)) if seg_records[i]["world"] != seg_records[i - 1]["world"] or seg_records[i]["light"] != seg_records[i - 1]["light"]]
    shots_qa = {
        "shots": [{"id": i + 1, "a": s["a"], "b": s["b"], "preset": s.get("shot_preset")} for i, s in enumerate(seg_records)],
        "sub_shots": [sh for s in seg_records for sh in s.get("sub_shots", [])],
        "xfade": xfades,
    }
    Path(os.path.join(args.out_dir, "shots_qa.json")).write_text(json.dumps(shots_qa, indent=2), encoding="utf-8")
    Path(os.path.join(args.out_dir, "cues.md")).write_text("\n".join(cues) + f"\n\nDuration: {total_s:.2f}s ({total_frames}f @ {fps}fps), shots={shot_count}\n", encoding="utf-8")
    print(f"DONE {final_p}: {total_s:.2f}s ({total_frames}f @ {fps}fps), {len(all_words)} words, {shot_count} shots, engines={sorted(engines_used)}, voices={sorted(voices_used)}")


if __name__ == "__main__":
    main()
