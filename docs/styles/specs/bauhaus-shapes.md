# Clean-Room Style Specification: Bauhaus shapes (`bauhaus-shapes`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room 1920s Weimar constructivist geometric modernism
- **Source Licence Note:** Clean-room specification written from historical Bauhaus design principles (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Strict modular grid dividing frame into quarter-circles, interlocking primary triangles, heavy black bars, and primary color blocks.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Off-white canvas #f4f1ea, Bauhaus black #111111, signal red #d92b2b, cobalt #1e50a2, yellow #eab308.

## 3. Typography & Captions
- Display: Geometric sans-serif (Inter Black), Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Quarter-circles pivot 90 degrees smoothly on grid intersections while primary bars slide lockstep into clean modernist compositions.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: crisp-ui.
