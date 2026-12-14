# Clean-Room Style Specification: Instruction manual (`instruction-manual`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar flat-pack assembly manual idea (concept only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Crisp numbered step boxes (01, 02, 03), black-outline isometric parts with dashed insertion vector arrows, screw rotation arcs, and hazard triangle.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Matte white manual paper #f4f4f0, pure black ink #111111, warning yellow #facc15, safety blue #2563eb.

## 3. Typography & Captions
- Display: Inter Black, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Parts glide smoothly along dashed assembly axes into place, torque rotation arrows spin gently, and step circles invert color on completion.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: crisp-ui.
