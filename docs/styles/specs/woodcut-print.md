# Clean-Room Style Specification: Woodcut print (`woodcut-print`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room carved linocut & directional gouge engraving
- **Source Licence Note:** Clean-room specification written from relief printmaking craft (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
High-contrast carved silhouettes filled with parallel white gouge cut lines, rough hand-inked outer frame border, and vermilion stamp seal.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Warm cotton rag #f2ece1, block-print charcoal #161513, vermilion chop ink #c83e2b.

## 3. Typography & Captions
- Display: Bold condensed block serif/sans, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Carved concentric sunburst rays rotate subtly, gouge sky waves undulate cleanly, and seal stamps punch crisply onto the print.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: organic.
