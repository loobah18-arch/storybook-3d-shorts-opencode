# Style Card — Lantern Story Studio

- **Format:** Vertical `1080×1920`, `30 fps`, ~2:00–2:30 emotional first-person `"I"` short films.
- **Visual Direction:** Blend of *The Lantern Bridge* warmth + *Ø SEGMENT ZERO* texture/shadow/prop richness.
  - **Characters:** Softer painted storybook 2D rigs — NO Roblox blocky shapes, NO thin stick arms/legs.
  - **Worlds:** Semi-real procedural PBR textures (wood grain, cobblestones, stone blocks, plaster, clay roof tiles, grass, bark, snow, water ripples) + subtle ink edge accents on foreground architecture/props.
  - **Lighting & Shadows:** `PCFSoftShadowMap` (2048×2048 tightly fitted per shot), soft grounded contact shadows under every character, glowing windows/lamps/hearth, additive sunbeams.
  - **Nature:** Curved multi-branch broadleaf trees, tiered pine boughs, fern clusters, flower boxes, layered fBm-noise ridge silhouettes with mist, soft FBM cloud layers, and a single-draw-call `InstancedMesh` grass field with vertex-shader wind.
  - **Renderer craft:** fBm noise displacement (boulders, snowdrifts, ridgelines, water waves), procedural modeling (trees, houses, split-rail fences, props), PBR standard/physical materials, 2048 PCF soft shadow mapping, custom animated Fresnel/sun-glint water shader, shader-strand volumetric god rays, emissive windows/lamps/hearth/lighthouse with additive halos, GPU point-sprite particle systems (rain, snow, petals/leaves, fireflies, sparkles), and dual-scale threshold bloom + split-tone color grading with cinematic vignette.
  - **Captions:** ONE deterministic renderer — bold rounded cream-white sans, crisp 17px dark outline + soft shadow, steady 1–2 word chunks, locked gold (`#ffd447`) active word, lower safe zone `y ≈ 70–76%` with automatic face-collision nudge, subtle upper-sky title card fading out by 2.7 s.
- **Audio:** Free multi-voice `edge-tts` cast (narrator `en-US-BrianNeural` / Kokoro `am_michael`; distinct partner/third voices), pre-TTS homograph/stutter sanitizer, 250–700 ms pauses, 7-beat dynamic felt piano/cello score, action-synced diegetic SFX (surface footsteps, door knock/creak, rain/thunder, wind, thud, chime/whoosh, heartbeat), 48 kHz, loudnorm target `-14 LUFS` ±1, no clipping, no >2 s mid-film silence.
- **Automation Rules:**
  - Zero PC / zero phone rendering — 100% GitHub Actions CPU.
  - Zero fallback stories — if Groq fails all 6 attempts, skip cleanly.
  - POV lock: first-person past tense narration only; never address the viewer as "you" outside quoted dialogue.
  - 7-beat arc with chronological time-of-day progression; sunrise/water/sky beats always exterior.
  - Shot grammar: 2–4 s average sub-shots (~40–60/story) with 9 presets, eased transitions, automated camera-subject occlusion hiding, safe margins ≥10% side / ≥12% top, caption clear band.
  - Hard QA gates: `script_qa`, `framing_and_occlusion_qa`, `continuity_qa`, `caption_qa`, `audio_qa`.
  - Strict gender-aligned outfits/hats/facial hair.
  - YouTube upload strictly OFF until approved.
