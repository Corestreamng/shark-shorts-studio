# Clean-Room Style Specification: Statechart flow (`statechart-flow`)

- **Category:** `diagrams-process`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tinycharts state-machine diagram concept (personal use only; clean-room behaviour spec)
- **Source Licence Note:** tinycharts personal-use source; clean-room reimplementation (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Rounded state capsules with entry filled circle, double-ring terminal state, orthogonal/curved transition arcs, and `[guard]` mono labels.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Deep slate #0f172a, crisp white #f8fafc, active cyan #22d3ee, guard amber #fbbf24.

## 3. Typography & Captions
- Display: Inter, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Glowing token traverses transition arcs edge-by-edge, illuminating target state borders and flipping active state badge.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: tech.
