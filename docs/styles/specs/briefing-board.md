# Clean-Room Style Specification: Briefing board (`briefing-board`)

- **Category:** `news-social`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room editorial evidence board & connected clue cards
- **Source Licence Note:** Clean-room specification written from investigative board diagrams (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Subtle textured board supporting pinned white index cards, bright pushpin circles, taut red thread lines linking clues, and highlighted sticky tag.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Warm cork/board #e7dcc8, index card #ffffff, yarn crimson #dc2626, charcoal ink #1c1917.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Red evidence strings zip from pin to pin tying cards together while clue cards tilt crisply into frame and magnifying ring glides over evidence.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: paper.
