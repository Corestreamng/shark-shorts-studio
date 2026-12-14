# Clean-Room Style Specification: Silhouette rhythm (`silhouette-rhythm`)

- **Category:** `stickman-character`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room theatrical shadow puppet & cyclorama stage
- **Source Licence Note:** Clean-room specification written from shadow-theater staging (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Dramatic gradient-lit theatrical backdrop illuminating crisp articulated silhouette figures, floating geometric props, and sweeping stage spotlight beams.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Silhouetted ink #09090b, saturated crimson cyclorama #dc2626, amber stage glow #fbbf24.

## 3. Typography & Captions
- Display: Oswald, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Articulated limb figures stride/gesture continuously while overhead volumetric light cones pan smoothly across the stage backdrop.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: af_bella, SFX: dramatic.
