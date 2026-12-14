# Clean-Room Style Specification: Transit map (`transit-map`)

- **Category:** `isometric-simulation`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room octilinear metro/subway schematic
- **Source Licence Note:** Clean-room specification written from classic metro map geometry (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Distinct color-coded metro lines intersecting at 45/90-degree octilinear bends, concentric white interchange hubs, tick stops, and river/zone water band.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Map off-white #f9f8f4, obsidian ink #111827, express crimson #ef4444, loop blue #2563eb.

## 3. Typography & Captions
- Display: Inter Bold, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Animated express train capsules glide smoothly along red and blue lines while interchange rings expand softly on train arrival.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: chime.
