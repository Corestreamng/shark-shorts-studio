# Clean-Room Style Specification: Telestrator (`telestrator`)

- **Category:** `news-social`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room broadcast sports/tactical freeze-frame telestrator
- **Source Licence Note:** Clean-room specification written from broadcast analysis overlays (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Tactical court/pitch grid lines beneath bright glowing ring spotlight, bold dashed run-path curves with arrowheads, and player X/O markers.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Field/court slate #0b2419, chalk yellow #facc15, tactical cyan #38bdf8, opponent coral #fb7185.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Tactical players slide smoothly across pitch markings while dashed telestrator route paths draw live and spotlight ring tracks focus.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: whistle.
