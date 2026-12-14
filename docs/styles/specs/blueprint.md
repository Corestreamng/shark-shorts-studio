# Clean-Room Style Specification: Blueprint (`blueprint`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar style idea: blueprint (name only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Technical engineering sheet with blueprint coordinate grid, corner registration marks, cross-hatched solids, arrowheads, and orthogonal dimension lines.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Ground #0b2a4a deep Prussian blue, crisp pale cyan ink #dff3ff, drafting amber #ffd166, grid blue #17406b.

## 3. Typography & Captions
- Display/Value: Oswald, Label: IBM Plex Mono, Caption: sans-fill.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Crisp expo.out mechanical drafting reveals, sliding caliper tick lines, and continuous sweep/rotate caliper highlights across 5 seconds.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george (default), SFX: tech.
