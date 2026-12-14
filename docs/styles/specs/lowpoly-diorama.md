# Clean-Room Style Specification: Low-poly diorama (`lowpoly-diorama`)

- **Category:** `isometric-simulation`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room faceted geometric diorama landscape
- **Source Licence Note:** Clean-room specification written from faceted vector geometry (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Floating faceted triangular island plinth built of crisp lit/shaded polygon triangles, geometric mountain peak, low-poly clouds, and orbital sun sphere.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Twilight sky #1e1b4b, coral facet #fb7185, pine teal #14b8a6, sunlight gold #fde047.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Entire diorama plinth breathes gently vertically while clouds drift across the sky planes and sun disc orbits slowly changing facet accents.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: ambient.
