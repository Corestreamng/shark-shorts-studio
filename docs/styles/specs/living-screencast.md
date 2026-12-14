# Clean-Room Style Specification: Living screencast (`living-screencast`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room OS desktop window & simulated UI workflow capture
- **Source Licence Note:** Clean-room specification written from clean UI product demo grammar (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Rounded OS application window with traffic-light controls, sidebar navigation, animated text/code rows, floating action button, and crisp arrow pointer.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Desktop dark #0f172a, window slate #1e293b, mac/linux dots #ef4444/#f59e0b/#22c55e, cursor blue #38bdf8.

## 3. Typography & Captions
- Display: Inter, Code/Terminal: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Vector cursor glides purposefully onto cards and CTA button triggering click ripple rings, toggle flips, and smooth drawer reveal.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: click.
