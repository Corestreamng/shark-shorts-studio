# Clean-Room Style Specification: Spreadsheet live (`spreadsheet-live`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room animated data spreadsheet & live formula model
- **Source Licence Note:** Clean-room specification written from spreadsheet UI mechanics (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Column headers (A–D), row numbers (1–7), formula bar (`=SUM(B2:B5)`), active green selection box with fill handle, and inline cell sparkline bars.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Cell white #ffffff, chrome grey #f1f5f9, grid line #cbd5e1, selection emerald #10b981.

## 3. Typography & Captions
- Display: Inter, Data/Formulas: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Active green cursor box hops cleanly across cells triggering instant live recalculation of totals and growing inline sparkline bars.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_heart, SFX: crisp-ui.
