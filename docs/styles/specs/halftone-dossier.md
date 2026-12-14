# Clean-Room Style Specification: Halftone dossier (`halftone-dossier`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room investigative press & Ben-Day CMYK print file
- **Source Licence Note:** Clean-room specification written from print reproduction aesthetics (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Tilted manila file card layers, coarse diagonal dot-grid halftone fields, thick black redaction bars, and skewed rubber stamp rectangle.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Manila folder #f5ebd6, printer black #111827, CMYK cyan #06b6d4, stamp crimson #dc2626.

## 3. Typography & Captions
- Display: Impact / Inter Black, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Black redaction strips peel back to reveal bold data labels, halftone wave sweeps continuously across background, and stamps thump into corner.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_michael, SFX: paper.
