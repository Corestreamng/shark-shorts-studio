# Clean-Room Style Specification: Pixel RPG (`pixel-rpg`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room 16-bit console RPG dialogue & stats HUD
- **Source Licence Note:** Clean-room specification written from classic console interface structure (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Classic double-bordered RPG menu windows, blocky pixelated sprite hero/gem graphic, segmented HP/XP progress bars, and triangular blinking selection cursor.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Midnight blue box #1e1b4b, crisp white frame #f8fafc, HP green #22c55e, gold coin #facc15.

## 3. Typography & Captions
- Display: Monospace bold pixel-crisp style, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Sprite bobs vertically on 2-beat loop, HP/XP bars drain and refill cleanly, selection triangle hops between options, and coin spins.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: 8bit.
