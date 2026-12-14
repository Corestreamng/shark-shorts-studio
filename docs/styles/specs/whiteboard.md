# Clean-Room Style Specification: Whiteboard (`whiteboard`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar style idea: whiteboard explainer (concept only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Bright dry-erase canvas with hand-drawn rounded idea boxes, chisel-tip highlight swipes, double-ended connector arrows, and sticky note tabs.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Dry-erase enamel white #f9fafb, marker black #111827, chisel red #ef4444, marker blue #2563eb.

## 3. Typography & Captions
- Display: Inter Bold, Label: IBM Plex Mono, Caption: light-pill.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Fast marker stroke-draw reveals, bouncy scale pops on sticky cards, and continuous sweeping underline/pointer highlights.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: pop.
