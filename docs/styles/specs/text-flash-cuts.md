# Clean-Room Style Specification: Text flash cuts (`text-flash-cuts`)

- **Category:** `kinetic-type-motion`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room high-tempo RSVP / single-word flash cut typography
- **Source Licence Note:** Clean-room specification written from kinetic reading & motion design (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Full-bleed full-width single & dual-word focal type cards flanked by progress cadence bar and rapid color-inversion background plates.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Midnight black #09090b, neon lime #bef264, stark white #ffffff, warning coral #fb7185.

## 3. Typography & Captions
- Display: Inter Black / Oswald Bold uppercase.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Full-screen inverted color plates cut crisply every ~0.8s while giant headline words punch to center with tight overshoot scales.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: punch.
