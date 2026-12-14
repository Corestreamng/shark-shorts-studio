# Clean-Room Style Specification: Game board (`game-board`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tinycharts tabletop path & rules diagram concept (personal use only; clean-room behaviour spec)
- **Source Licence Note:** tinycharts personal-use source; clean-room reimplementation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Winding S-curve numbered square tiles on a tabletop grid with dice pip indicator, player pawn discs, and turn-rule banner.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Parchment #f5efe6, dark walnut #292524, crimson token #dc2626, forest tile #16a34a.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Two pawn discs hop energetically along tile steps while dice face cycles/rolls and active tile highlights flare beneath the pawn.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: pop.
