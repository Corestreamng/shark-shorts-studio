# Clean-Room Style Specification: Data dashboard (`data-dashboard`)

- **Category:** `data-charts`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room telemetry card + metric chart layout
- **Source Licence Note:** Clean-room specification written from functional UI requirements (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Rounded multi-card analytics cockpit featuring KPI headline tiles, animated bar/sparkline modules, and live status indicator dots.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Slate midnight #0c1220, snow ink #f8fafc, cyan telemetry #38bdf8, emerald gain #34d399.

## 3. Typography & Captions
- Value: Inter Bold tabular numerals, Label: IBM Plex Mono, Caption: sans-fill.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Staggered panel entrance, smoothly interpolated bar growth & counting numbers, plus periodic telemetry cursor scan.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: crisp-ui.
