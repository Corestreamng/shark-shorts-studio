# Clean-Room Style Specification: Stained glass (`stained-glass`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room cathedral rose-window & leaded jewel glass
- **Source Licence Note:** Clean-room specification written from leaded glasswork geometry (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Radial rose-window mosaic divided by heavy black lead cames into glowing jewel-toned geometric petals and arch lancets.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Lead cameo black #0b0b0e, ruby red #e11d48, sapphire #2563eb, emerald #10b981, amber #f59e0b.

## 3. Typography & Captions
- Display: Bold dignified serif/condensed, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Sweeping volumetric sunbeam caustics glide across the glass mosaic brightening sequential stained facets while central rosette rotates slowly.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: chime.
