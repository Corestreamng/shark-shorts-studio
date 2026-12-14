# Clean-Room Style Specification: Daily clock (`daily-clock`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tinycharts circular 24-hour schedule concept (personal use only; clean-room behaviour spec)
- **Source Licence Note:** tinycharts personal-use source; clean-room reimplementation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Centered radial clock dial segmented into color-coded activity wedges, hour ticks around outer ring, sweeping minute/hour hand, and center clock pill.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Alabaster #faf8f5, espresso ink #1c1917, sunrise amber #ea580c, twilight indigo #4f46e5.

## 3. Typography & Captions
- Value: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Clock hand sweeps smoothly around 360 degrees while radial activity sectors illuminate sequentially and legend pill highlights the active block.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: tick.
