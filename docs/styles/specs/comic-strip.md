# Clean-Room Style Specification: Comic strip (`comic-strip`)

- **Category:** `stickman-character`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room graphic novel panel gutter & action bubble style
- **Source Licence Note:** Clean-room specification written from comic-book layout grammar (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Bold black-bordered diagonal & stacked comic panels separated by white gutters, halftone corner dots, jagged starburst action text, and speech balloons.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Newsprint white #fefce8, heavy India ink #09090b, comic yellow #facc15, action red #ef4444.

## 3. Typography & Captions
- Display: Impact / Oswald Black, Label: Inter Bold.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Panels snap dramatically into place with comic pop scale bounces, expressive stick characters lean forward dynamically, and starburst caption flashes.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: comic.
