# Clean-Room Style Specification: Flow machine (`flow-machine`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tinycharts branching flowchart concept (personal use only; clean-room behaviour spec)
- **Source Licence Note:** tinycharts personal-use source; clean-room reimplementation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Start capsule feeding a rotated decision diamond splitting into YES/NO tracks with parallel task rectangles and merge gate.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Warm paper #f8fafc, charcoal ink #0f172a, cobalt pass #2563eb, coral branch #f97316.

## 3. Typography & Captions
- Display: Inter, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Multiple colored flow pellets stream continuously down the entry spine, split dynamically at the diamond, and trigger output pulse checks.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: crisp-ui.
