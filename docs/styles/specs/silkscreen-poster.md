# Clean-Room Style Specification: Silkscreen poster (`silkscreen-poster`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room multi-pass gig screenprint with spot-color offset
- **Source Licence Note:** Clean-room specification written from flat-ink screenprinting craft (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Overlapping flat geometric silhouettes deliberately offset slightly between spot color passes creating vivid third-color multiply zones.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Charcoal stock #18181b, screenprint peach #fdba74, cobalt #3b82f6, magenta #ec4899.

## 3. Typography & Captions
- Display: Heavy condensed poster font, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Spot-color registration layers shift dynamically into & out of alignment on musical beats while bold poster shapes slide cleanly across frame.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: punch.
