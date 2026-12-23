# Storybook 3D Shorts (OpenCode)

100% free cloud-rendered vertical animated story movies (**1080×1920 @ 30 fps**).
Started from Antigravity's draft and continued in OpenCode.
Zero PC or phone rendering — everything builds and renders inside **GitHub Actions** across 20 parallel shards.

## What Makes It Special
- **Softer painted storybook 2D characters** (never Roblox blocky, never thin sticks): rounded proportions, bending elbows & knees, walk/run/sit/wave/handover/cry/shiver/cheer poses, scarf & hair sway, automatic blinking, 16 facial expressions, 14 hand-held props, and strict gender-matched outfits.
- **4 reusable textured 3D worlds** with subtle ink accents, real soft shadows, glossy water & puddle reflections, swaying plants, and tiny props:
  1. `bridge_town` — European chain bridge, half-timber houses, flower boxes, puddles, market stall, swing park, stone tower balcony, river with paper boats, chimney smoke.
  2. `forest_trail` — Winding dirt path, branching oaks & tiered pines, swaying grass & ferns, mossy log seat, reflective pond, wooden footbridge, dappled sunbeams.
  3. `cozy_room` — Wood floorboards, woven rug, flickering stone fireplace, checkered tea table, arched live-weather window with swaying curtains, framed art, pendant lamp.
  4. `harbor_street` — Wet reflective cobbles, optional snowdrifts, wooden pier, bobbing rowboat, shimmering bay, rotating lighthouse beam, snowy pines & distant mountains.
- **Rich weather & VFX**: rain + puddle splash rings, snow + walking footprints, drifting flower petals, autumn leaves, dust motes/fireflies, sunrise sparkles, flying birds, speed lines.
- **Emotional 2–2.5 min first-person storytelling**: 2-step Groq writer (`audio/story_writer.py`) with **zero fallback stories** (retries up to 6x, skips cleanly if all fail) + auto-logged `story/used_stories.json` so plots never repeat.
- **Free 48 kHz soundtrack**: `edge-tts` US narrator (`en-US-BrianNeural`, Kokoro `am_michael` backup) + felt piano, cello, reverb, world ambience, and surface-matched footsteps targeting `-14 LUFS`.
- **Bold 1–3 word bottom captions** with active-word golden highlight kept clear of faces.

## Branches (Engine Comparison)
Both branches share the exact same `studio/`, `audio/`, `qa/`, and `story/` core:
- `engine/puppeteer-ffmpeg` (also default on `main`): **Three.js + Puppeteer + FFmpeg** (20 shards, lighter & faster CPU render).
- `engine/remotion`: **Three.js + Remotion** (20 shards, proven Remotion render wrapper around the exact same `StudioEngine`).

## Setup (One-Time)
1. In GitHub → **Settings → Secrets and variables → Actions**, add `GROQ_API_KEY` (free Groq key).
2. Run **Actions → Preview All 4 Worlds** first to inspect the 16-shot visual proof contact sheet (~2 min).
3. Run **Actions → Render Story Movie** to generate a brand-new 2–2.5 min 30 fps MP4 + QA report.
4. **YouTube uploads are strictly OFF** until you approve test renders.
