# Clean-Room Style Specification: Rubber hose (`rubber-hose`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room vintage 1930s monochrome pie-cut cartoon aesthetic
- **Source Licence Note:** Clean-room specification written from early animation visual conventions (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Soft vignette Iris-out circle backdrop, smiling sun/gear character with pie-cut eyes, bouncy curved noodle arms, and subtle vertical film gate jitter.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Warm silver-nitrate grey #22201d, cream cel #f5eedc, vintage sepia ink #0f0e0c, amber highlight #f59e0b.

## 3. Typography & Captions
- Display: Rounded playful retro headline, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Character squashes and stretches continuously at upbeat bounce tempo while arms wave smoothly and vignette film iris pulses.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: comic.
