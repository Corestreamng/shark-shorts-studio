# Clean-Room Style Specification: Archive light-table (`archive-lighttable`)

- **Category:** `cinematic-documentary`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room conservation archive frosted slide light-table
- **Source Licence Note:** Clean-room specification written from museum & film preservation tables (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Glowing backlit frosted surface arranged with 35mm contact film strips (perforated sprockets), mounted slide frames, and sliding optical loupe.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Frosted illuminated white #f4f6f8, slide-mount slate #1e293b, sprocket amber #d97706, archival blue #2563eb.

## 3. Typography & Captions
- Display: Inter, Archival Stamp: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Contact film strip glides horizontally across the glowing light table while magnifying glass loupe hovers and highlights individual slide frames.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: soft.
