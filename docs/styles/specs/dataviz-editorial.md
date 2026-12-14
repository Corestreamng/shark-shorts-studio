# Clean-Room Style Specification: DataViz editorial (`dataviz-editorial`)

- **Category:** `data-charts`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room broadsheet publication journalism chart style
- **Source Licence Note:** Clean-room specification written from editorial charting conventions (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Thin top kicker bar, strong headline rule, clean hairline horizontal gridlines, dual smooth curve/area trajectories, shaded forecast band, and callout dot annotation.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Newsprint warm cream #f6f3ec, deep charcoal #18181b, editorial burgundy #b91c1c, slate blue #334155.

## 3. Typography & Captions
- Display: Georgia / Playfair / Inter serif-inspired bold, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Trend curve stroke draws swiftly across decades, shaded forecast window sweeps open, and peak outlier ring pings cleanly.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: soft.
