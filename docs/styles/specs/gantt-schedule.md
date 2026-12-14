# Clean-Room Style Specification: Gantt schedule (`gantt-schedule`)

- **Category:** `data-charts`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room project timeline Gantt chart pattern
- **Source Licence Note:** Clean-room specification written from functional charting requirements (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Weekly column grid lines, labeled swim-rows, rounded duration bars with inner percentage completion fill, elbow dependency connectors, and vertical TODAY marker.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Crisp paper #f8fafc, slate #0f172a, indigo bar #4f46e5, emerald done #10b981.

## 3. Typography & Captions
- Display: Inter, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- TODAY vertical beam glides smoothly left-to-right across weeks while task progress fills expand and milestone diamonds pulse.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: crisp-ui.
