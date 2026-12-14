# Clean-Room Style Specification: Dark documentary (`dark-documentary`)

- **Category:** `cinematic-documentary`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room investigative widescreen documentary framing
- **Source Licence Note:** Clean-room specification written from cinema documentary title systems (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
2.39:1 top/bottom cinema matte letterbox framing a slow-moving atmospheric light beam, delicate horizontal film grain ticks, and chapter title plate.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Film noir black #08090c, muted bronze gold #d4a359, bone white #e7e5e4, shadow slate #27272a.

## 3. Typography & Captions
- Display: Tracking-wide serif/sans caps, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Letterbox horizon glow pans slowly across frame while wide-tracked chapter title emerges through subtle depth fade and bronze rule expands.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: cinema.
