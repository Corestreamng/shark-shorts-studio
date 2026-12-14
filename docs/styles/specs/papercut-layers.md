# Clean-Room Style Specification: Papercut layers (`papercut-layers`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room multi-plane cut cardstock light-box craft
- **Source Licence Note:** Clean-room specification written from physical diorama layering (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Four stacked organic & arched cardstock planes separated cleanly via drop-shadow depth offsets forming a recessed tunnel diorama.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Layered matte teal #0d9488, cream sheet #fef3c7, coral sheet #fb7185, deep navy #1e293b.

## 3. Typography & Captions
- Display: Inter Bold, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Each paper cut plane shifts with distinct parallax velocity (foreground fast, distant horizon slow) while layered clouds/leaves sway.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: paper.
