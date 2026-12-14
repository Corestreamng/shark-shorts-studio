# Clean-Room Style Specification: Circuit board (`circuit-board`)

- **Category:** `isometric-simulation`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room PCB copper trace & chip simulation
- **Source Licence Note:** Clean-room specification written from electronics visualization patterns (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
45-degree routed copper bus traces, circular via holes, QFP microchip package with outer pins, capacitor banks, and silkscreen component IDs.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Solder-mask emerald #052e16, copper gold #fbbf24, trace lime #4ade80, pad cream #fef3c7.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- High-speed glowing logic pulses stream along multi-trace buses, chip core heatmap ripples outward, and status SMD LEDs blink in rhythm.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: tech.
