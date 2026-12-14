# Clean-Room Style Specification: Iso infographic (`iso-infographic`)

- **Category:** `isometric-simulation`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room layered isometric platform infographic
- **Source Licence Note:** Clean-room specification written from 3D extruded chart geometry (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Three-face isometric extruded column blocks sitting on an angled diamond tile grid with vertical floating flag pins.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Soft cloud #eef2ff, slate navy #1e1b4b, coral prism #f43f5e, mint prism #10b981.

## 3. Typography & Captions
- Display: Inter Black, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Extruded prism pillars rise smoothly in staggered waves, floating metric flags bob vertically, and ground shadow diamonds scale dynamically.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: pop.
