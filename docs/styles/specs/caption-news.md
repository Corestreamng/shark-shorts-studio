# Clean-Room Style Specification: Caption news (`caption-news`)

- **Category:** `news-social`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room breaking-news social video card & live audio bar
- **Source Licence Note:** Clean-room specification written from broadcast social news cards (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Top pulsing `LIVE` pill, clean quote-card frame with left accent stripe, multi-bar equalizer waveform, and sliding lower-third ticker strip.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Broadcast navy #0f172a, breaking crimson #dc2626, crisp white #ffffff, gold accent #fbbf24.

## 3. Typography & Captions
- Display: Inter ExtraBold, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Audio waveform bars dance energetically at live tempo, lower-third ticker glides smoothly, and highlighted quote marker sweeps across text.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: broadcast.
