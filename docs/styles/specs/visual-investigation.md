# Clean-Room Style Specification: Visual investigation (`visual-investigation`)

- **Category:** `news-social`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room OSINT forensic coordinate grid & document callout
- **Source Licence Note:** Clean-room specification written from visual journalism forensics (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Satellite coordinate grid backdrop (`LAT/LON` edge ticks), elevated forensic excerpt cards with yellow marker highlight sweeps, and timestamp scrubber.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Forensic charcoal #111317, paper excerpt #f8fafc, evidence yellow #fde047, coordinate cyan #38bdf8.

## 3. Typography & Captions
- Display: Inter Bold, Coords/Timestamps: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Zoom target bracket locks crisply onto map sector while white document excerpt rises up and yellow highlighter strip sweeps smoothly across key phrase.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: news.
