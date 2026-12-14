# Clean-Room Style Specification: Timeline scale (`timeline-scale`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tinycharts chronological scale concept (personal use only; clean-room behaviour spec)
- **Source Licence Note:** tinycharts personal-use source; clean-room reimplementation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Graduated major/minor tick axis spanning vertically or horizontally, alternating milestone callout cards anchored by stem dots, and time cursor.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Obsidian navy #111827, cream #f3f4f6, warm gold #f59e0b, teal #2dd4bf.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Scrubber playhead slides smoothly down the axis while milestone cards pop outward sequentially and era bracket spans expand.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: soft.
