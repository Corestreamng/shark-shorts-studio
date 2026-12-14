# Clean-Room Style Specification: Astro orbit (`astro-orbit`)

- **Category:** `science-biology`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room orbital mechanics & gravitational well diagram
- **Source Licence Note:** Clean-room specification written from astrodynamics visualization (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Elliptical Kepler orbit paths around an off-center star focal point, swept equal-area wedge sectors, aphelion/perihelion pins, and tangent velocity vector.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Deep space #030712, starlight #f8fafc, solar amber #fbbf24, orbital blue #60a5fa.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Orbiting bodies accelerate smoothly near perihelion while vector arrows scale dynamically and equal-area sector triangles sweep behind.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: space.
