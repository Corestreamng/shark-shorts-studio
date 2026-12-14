# Clean-Room Style Specification: Annotated scene (`annotated-scene`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tinycharts visual callout annotation concept (personal use only; clean-room behaviour spec)
- **Source Licence Note:** tinycharts personal-use source; clean-room reimplementation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Central geometric hero subject surrounded by crisp elbow leader lines, numbered magnification loupe rings, and floating callout plates.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Charcoal matte #141619, ivory #f9fafb, lime highlight #a3e635, sky cyan #38bdf8.

## 3. Typography & Captions
- Display: Inter, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Crosshair targets glide across subject parts, loupe ring expands and pulses cleanly, and numbered leader lines draw outward smoothly.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: tech.
