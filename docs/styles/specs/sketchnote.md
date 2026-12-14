# Clean-Room Style Specification: Sketchnote (`sketchnote`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar visual sketchnote aesthetic (concept only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Loose sketchbook canvas with subtle dot pattern, double-rimmed idea containers, starburst badges, squiggly connectors, and marker swoosh highlights.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Cream dot-grid journal #fdfbf7, ink charcoal #1e293b, highlighter yellow #fde047, coral pen #fb7185.

## 3. Typography & Captions
- Display: Inter Bold, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Highlighter yellow bars sweep behind key phrases, inked arrows draw diagonally, and starburst stickers tilt and bounce rhythmically.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: soft.
