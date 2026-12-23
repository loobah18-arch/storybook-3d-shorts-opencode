# Style Card — Lantern Story Studio

- **Format:** Vertical `1080×1920`, `30 fps`, ~2:00–2:30 emotional first-person `"I"` short films.
- **Visual Direction:** Blend of *The Lantern Bridge* warmth + *Ø SEGMENT ZERO* texture/shadow/prop richness.
  - **Characters:** Softer painted storybook 2D rigs — NO Roblox blocky shapes, NO thin stick arms/legs.
  - **Worlds:** Semi-real procedural PBR textures (wood grain, cobblestones, stone blocks, plaster, clay roof tiles, grass, bark, snow, water ripples) + subtle ink edge accents on foreground architecture/props.
  - **Lighting & Shadows:** `PCFSoftShadowMap` (2048×2048 tightly fitted per shot), soft grounded contact shadows under every character, glowing windows/lamps/hearth, additive sunbeams.
  - **Nature:** Curved multi-branch broadleaf trees, tiered pine boughs, swaying grass tufts, fern clusters, flower boxes, rolling hills & mountains.
  - **Reflections:** Glossy Fresnel animated water/pond/bay/puddle surfaces.
  - **Captions:** Bold 1–3 word white captions with thick dark stroke + golden active-word pop at `y = 78.5%` (clear of faces & Shorts UI).
- **Audio:** Free `edge-tts` (`en-US-BrianNeural`, Kokoro `am_michael` backup), 48 kHz felt piano + cello + world ambience + surface footsteps + foley SFX, loudnorm target `-14 LUFS`.
- **Automation Rules:**
  - Zero PC / zero phone rendering — 100% GitHub Actions CPU.
  - Zero fallback stories — if Groq fails all 6 attempts, skip cleanly.
  - Strict gender-aligned outfits/hats/facial hair.
  - YouTube upload strictly OFF until approved.
