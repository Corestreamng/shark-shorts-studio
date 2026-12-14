# Clean-Room Style Specification: Terminal CRT (`terminal-crt`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by lemo-opuscar style idea: retro terminal (concept only)
- **Source Licence Note:** docs CC BY-NC 4.0, code MIT; idea only, nothing copied (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Curved CRT bezel vignette, horizontal scanline overlay, command prompt prefix lines, ASCII progress bars, and blinking block cursor.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Phosphor abyss #061109, P39 CRT green #4ade80, amber alert #fbbf24, dim phosphor #14532d.

## 3. Typography & Captions
- All monospace: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Line-by-line log streaming reveal, smooth phosphor progress bar sweeps, blinking cursor pulse, and rolling scan beam.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: retro-beep.
