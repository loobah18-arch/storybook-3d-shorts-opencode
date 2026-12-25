# Storybook 3D Shorts (OpenCode)

100% free cloud-rendered vertical animated story movies (**1080×1920 @ 30 fps**).
Started from Antigravity's draft and continued in OpenCode.
Zero PC or phone rendering — everything builds and renders inside **GitHub Actions** across 20 parallel shards.

## What Makes It Special
- **Softer painted storybook 2D characters** (never Roblox blocky, never thin sticks): rounded proportions, bending elbows & knees, contact poses (swing seated gripping ropes, bench/hearth sit, wall slump, lie side-by-side, hug, hand-hold, lean/kiss, door push, stairs, prop handover, crying kneel), eased transitions, secondary motion, grounded shadows, audio-amplitude mouth sync, `crying_stream` tears, 17 expressions, 17 hand-held props, and strict gender-matched outfits.
- **4 reusable textured 3D worlds** with subtle ink accents, real soft shadows, glossy water & puddle reflections, swaying plants, and tiny props:
  1. `bridge_town` — European chain bridge, half-timber houses, flower boxes, puddles, market stall, swing park, stone tower balcony, river with paper boats, chimney smoke.
  2. `forest_trail` — Winding dirt path, branching oaks & tiered pines, swaying grass & ferns, mossy log seat, reflective pond, wooden footbridge, dappled sunbeams.
  3. `cozy_room` — Wood floorboards, woven rug, flickering stone fireplace, checkered tea table, arched live-weather window with swaying curtains, framed art, pendant lamp.
  4. `harbor_street` — Wet reflective cobbles, optional snowdrifts, wooden pier, bobbing rowboat, shimmering bay, rotating lighthouse beam, snowy pines & distant mountains.
- **Rich weather & VFX**: ridge-silhouette mountains + mist, FBM cloud sprites, soft volumetric light beams, round snow bokeh, angled depth-layered rain with wind, puddle ripples, petals, leaves, fireflies, birds — outdoor weather/birds hard-disabled inside `cozy_room`.
- **Emotional 2–2.5 min first-person storytelling**: 2-step Groq writer (`audio/story_writer.py`) with **zero fallback stories** (retries up to 6x, skips cleanly if all fail) + auto-logged `story/used_stories.json`. Closed manifest (`studio/manifest.json`): 7-beat arc, chronological `timeOfDay` (morning→day→golden→dusk→storm→sunrise), strict first-person POV lock (every beat narrated by hero "I/we"; no third-person narration, no viewer "you" outro), sunrise/water/sky always exterior, tagged multi-voice dialogue, `pauseAfterMs` 250–700 ms, diegetic state/counter props, strict prop ownership transfer on `handover_prop`.
- **Free 48 kHz soundtrack**: pre-TTS sanitizer (duplicate words, numbers/punctuation, homographs: past-tense `read`→red, `tear`, `wind`, `live`), multi-voice `edge-tts` cast where **all narration stays in the hero/narrator voice and side-character voices speak only quoted dialogue** (narrator `en-US-BrianNeural` / Kokoro `am_michael`; distinct partner/third voices with Kokoro fallbacks), 7-beat dynamic score arc, action-synced diegetic SFX, per-word speaker + audio amplitude timings for lip sync, targeting `-14 LUFS`.
- **ONE deterministic caption renderer**: bold rounded white sans with crisp dark outline + soft shadow, steady 1–2 word chunks, locked cream/gold palette, lower safe zone 70–76% with face-collision nudge, subtle title card fading by 2.7 s.

## Branches (Engine Comparison)
Both branches share the exact same `studio/`, `audio/`, `qa/`, and `story/` core:
- `main`: **Three.js + Puppeteer + FFmpeg** (20 shards, lighter & faster CPU render).
- `engine/remotion`: **Three.js + Remotion** (20 shards, Remotion render wrapper around the exact same `StudioEngine`).

## Setup (One-Time)
1. In GitHub → **Settings → Secrets and variables → Actions**, add `GROQ_API_KEY` (free Groq key).
2. Run **Actions → Preview All 4 Worlds** first to inspect the 16-shot visual proof contact sheet (~2 min).
3. Run **Actions → Render Story Movie** to generate a brand-new 2–2.5 min 30 fps MP4 + preview pack + QA reports.
4. **YouTube uploads are strictly OFF** until you approve test renders.

## Manual Triggers
```bash
gh workflow run "Preview All 4 Worlds (Puppeteer + FFmpeg)" --ref main
gh workflow run "Render Story Movie (Puppeteer + FFmpeg, 20 shards, 30 fps)" --ref main
```
Artifacts: `puppeteer-worlds-preview` (16 caption-enabled stills + contact sheet + framing diagnostic), `story-video-mp4` (`lantern_story.mp4`), `story-preview-pack` (contact sheet, 12 sampled real-story stills, QA reports, timings/story/cues).
Hard QA gates (fail the run): `script_qa`, `framing_and_occlusion_qa` (≥10% side / ≥12% top safe margins, caption band clear of faces, automated occluder hiding), `continuity_qa` (2–4 s sub-shot grammar, ~40–60 shots, chronology, ownership, A/V sync), `caption_qa` (word/chunk/homograph/lipsync checks), `audio_qa` (-14 LUFS ±1, no clipping, no >2 s mid-film silence, 48 kHz stereo).
GitHub Actions use verified Node 24-compatible action majors (`checkout@v7`, `setup-node@v7`, `setup-python@v7`, `upload-artifact@v7`, `download-artifact@v8`, `pnpm/action-setup@v6`).
