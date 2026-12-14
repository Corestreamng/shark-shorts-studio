# Clean-Room Style Specification: Chalkboard (`chalkboard`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar style idea: chalkboard (name only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Dusty matte board border with hand-drawn rough chalk underlines, circled formulas, dotted callout arrows, and chalk eraser smudges.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Slate matte board #16231d, chalk off-white #f5f2e7, pastel coral #ff9e80, butter yellow #ffe082.

## 3. Typography & Captions
- Display: Permanent Marker / Inter bold, Label: IBM Plex Mono, Caption: bar-dark.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Stroke-draw chalk paths revealing progressively, gentle jitter/wobble accents, and sweeping underline/highlight rings.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: soft.
