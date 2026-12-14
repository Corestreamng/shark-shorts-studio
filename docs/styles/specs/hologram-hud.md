# Clean-Room Style Specification: Hologram HUD (`hologram-hud`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room sci-fi holographic projection interface
- **Source Licence Note:** Clean-room specification written from volumetric HUD design (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Concentric broken telemetry rings, floating wireframe cube projection, corner bracket lock-ons, and vertical calibration bars.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Deep space #020814, hologram cyan #22d3ee, ice white #ecfeff, warning amber #f59e0b.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Outer ring segments counter-rotate continuously, wireframe polyhedron oscillates smoothly, and horizontal scan beam sweeps top to bottom.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: sci-fi.
