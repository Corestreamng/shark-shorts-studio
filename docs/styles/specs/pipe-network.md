# Clean-Room Style Specification: Pipe network (`pipe-network`)

- **Category:** `isometric-simulation`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room industrial fluid & data conduit schematic
- **Source Licence Note:** Clean-room specification written from industrial SCADA graphics (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Thick rounded-elbow piping junctions, circular rotary valve wheels, dual analog pressure dial gauges, and storage tank vessel with fluid level.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Gunmetal #111827, steel pipe #475569, pressurized cyan #06b6d4, warning orange #f97316.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Bright fluid slugs surge continuously through pipe branches, tank liquid level oscillates smoothly, and valve handwheels rotate.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: industrial.
