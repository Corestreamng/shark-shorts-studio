# Clean-Room Style Specification: Microscope slide (`microscope-slide`)

- **Category:** `science-biology`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room optical microscope circular reticle viewport
- **Source Licence Note:** Clean-room specification written from optical microscopy instrumentation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Centered circular eyepiece vignette with calibrated crosshair ticks, micron scale bar (`50 µm`), translucent cellular membranes, and drifting microbes.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Dark optical surround #05080c, glowing amber slide #1e293b, bioluminescent cyan #22d3ee, stain magenta #e879f9.

## 3. Typography & Captions
- Display: IBM Plex Mono, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Organelles and glowing cells drift smoothly inside the lens circle while objective focus ring expands/contracts and crosshair scanner sweeps.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: soft.
