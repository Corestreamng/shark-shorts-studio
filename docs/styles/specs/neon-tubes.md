# Clean-Room Style Specification: Neon tubes (`neon-tubes`)

- **Category:** `kinetic-type-motion`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room bent-glass neon signage against night backdrop
- **Source Licence Note:** Clean-room specification written from physical neon signage optics (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Dark atmospheric wall backing rounded-cap neon vector shapes built from wide colored outer bloom plus crisp white-hot inner filament core.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Night brick #0a0612, hot magenta neon #f43f5e, electric cyan neon #22d3ee, tube core #ffffff.

## 3. Typography & Captions
- Display: Rounded bold tube lettering / Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Neon shapes power on with brief realistic electrical ignition pulse, shimmer continuously, and cycle glowing outer tube halo.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: synth.
