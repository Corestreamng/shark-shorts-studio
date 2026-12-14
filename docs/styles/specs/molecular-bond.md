# Clean-Room Style Specification: Molecular bond (`molecular-bond`)

- **Category:** `science-biology`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room molecular chemistry orbital diagram
- **Source Licence Note:** Clean-room specification written from chemistry visualization standards (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Ring lattice & covalent double/single bond rods linking gradient-shaded atom spheres surrounded by tilted elliptical electron orbital tracks.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Lab indigo #090d1f, silver ink #e2e8f0, oxygen coral #f43f5e, electron cyan #38bdf8.

## 3. Typography & Captions
- Display: Inter, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Atoms gently oscillate around equilibrium while bright electrons orbit rapidly on tilted rings and bond glow transfers during reaction pulse.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: tech.
