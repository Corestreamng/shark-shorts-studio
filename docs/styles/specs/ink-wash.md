# Clean-Room Style Specification: Ink wash (`ink-wash`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room sumi-e wet ink diffusion & brush calligraphy
- **Source Licence Note:** Clean-room specification written from East Asian brush-wash techniques (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Soft radial ink-bloom blotches combined with sweeping tapered enso brush circles, misty horizon strokes, and square cinnabar chop mark.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Raw rice paper #f7f5f0, sumi black #171717, diluted charcoal #737373, cinnabar stamp #b91c1c.

## 3. Typography & Captions
- Display: Bold expressive strokes, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Wet ink circles expand softly with organic scale diffusion while sweeping brush paths draw gracefully across wide negative space.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: ambient.
