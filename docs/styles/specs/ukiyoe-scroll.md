# Clean-Room Style Specification: Ukiyo-e scroll (`ukiyoe-scroll`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room Japanese woodblock pigment & wave composition
- **Source Licence Note:** Clean-room specification written from historical woodblock print conventions (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Layered curling sea-wave arcs with crisp ink outlines, rising vermilion sun disc behind mountain ridges, drifting cloud bands, and vertical cartouche box.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Rice washi #efe6d5, sumi ink #1f2421, Prussian indigo #1d4e89, persimmon vermilion #d1492f.

## 3. Typography & Captions
- Display: Vertical-friendly bold condensed, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Ocean wave crests surge and roll rhythmically across overlapping planes while mist bands glide gently over rising sun.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: soft.
