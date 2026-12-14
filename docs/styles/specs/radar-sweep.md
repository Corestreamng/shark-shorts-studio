# Clean-Room Style Specification: Radar sweep (`radar-sweep`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room aviation/naval PPI radar display
- **Source Licence Note:** Clean-room specification written from radar scope instrumentation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Concentric range rings, 30-degree compass azimuth bezel, sweeping sector wedge gradient, and crisp target contact blips with vector track tails.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Scope slate #04120c, phosphor lime #4ade80, echo glow #86efac, alert amber #f59e0b.

## 3. Typography & Captions
- All monospace: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Rotating 360-degree radar sweep wedge circles smoothly while contact blips flare brightly on beam pass and fade softly between sweeps.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: sonar.
