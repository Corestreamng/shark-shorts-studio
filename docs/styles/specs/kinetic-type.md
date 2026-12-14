# Clean-Room Style Specification: Kinetic type (`kinetic-type`)

- **Category:** `kinetic-type-motion`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar style idea: kinetic typography (concept only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Typographic stage anchored by giant headline phrases, sliding accent highlight blocks, thin structural rules, and kinetic punctuation marks.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Pitch black #09090b, chalk white #fafafa, electric vermilion #ff4d4d, acid lime #bef264.

## 3. Typography & Captions
- Display: Oswald ExtraBold / Inter Black, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Snappy word-by-word slams, Elastic/Expo wipe reveals, sliding rule sweeps, and rhythmic scale pulses locked to narration beats.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: punch.
