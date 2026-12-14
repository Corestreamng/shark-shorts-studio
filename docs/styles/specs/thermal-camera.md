# Clean-Room Style Specification: Thermal camera (`thermal-camera`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room FLIR false-color infrared thermography
- **Source Licence Note:** Clean-room specification written from infrared imaging palettes (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Layered organic radial thermal heat plumes inside calibrated FLIR viewfinder reticle, center spot meter (`+ 98.4°C`), and vertical inferno colorbar.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Cold purple #1e0b36, mid magenta #b8255f, hot orange #f97316, white-hot core #fef08a.

## 3. Typography & Captions
- All monospace: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Thermal heat blobs breathe and rise dynamically like heat convection while spot meter tracks peak hotspot updating digital readout.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: tech.
