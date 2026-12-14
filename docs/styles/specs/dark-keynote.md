# Clean-Room Style Specification: Dark keynote (`dark-keynote`)

- **Category:** `kinetic-type-motion`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room ultra-minimal product keynote presentation stage
- **Source Licence Note:** Clean-room specification written from executive keynote visual systems (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Soft overhead radial spotlight ellipse on pure dark obsidian background, monolithic centered headline, thin horizontal hairline, and giant stat hero.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Obsidian #050507, titanium white #f8fafc, metallic silver #94a3b8, product cyan #38bdf8.

## 3. Typography & Captions
- Display: Inter ExtraBold tight tracking, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Spotlight gradient swells slowly from darkness while large hero numerals count cleanly upward and razor rule expands from center.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: soft.
