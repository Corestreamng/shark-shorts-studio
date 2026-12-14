# Clean-Room Style Specification: Anatomical plate (`anatomical-plate`)

- **Category:** `science-biology`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room classic medical atlas cutaway plate
- **Source Licence Note:** Clean-room specification written from anatomical illustration layout (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Framed botanical/medical atlas border, layered stylized organ silhouette with internal vascular branching lines and numbered radial callout tags.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Aged atlas vellum #f3ead8, sepia charcoal #29211d, arterial crimson #b91c1c, venous navy #1d4ed8.

## 3. Typography & Captions
- Display: Georgia / serif style, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Heartbeat wave pulses rhythmically through arterial/venous vessel paths while organ highlight layer breathes smoothly and callout leaders trace out.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: soft.
