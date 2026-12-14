# Clean-Room Style Specification: Eco foodweb (`eco-foodweb`)

- **Category:** `science-biology`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room trophic pyramid & ecosystem energy flow
- **Source Licence Note:** Clean-room specification written from ecological system diagrams (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Circular ecological ring of organism badges (Sun -> Producer -> Herbivore -> Apex -> Decomposer) linked by thick curved directional energy ribbons.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Sage mist #f0f7f4, forest ink #143326, sun gold #eab308, leaf emerald #16a34a.

## 3. Typography & Captions
- Display: Inter, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Energy packets pulse upward and clockwise through trophic arcs while biomass bars expand proportionally and solar rays shimmer.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: organic.
