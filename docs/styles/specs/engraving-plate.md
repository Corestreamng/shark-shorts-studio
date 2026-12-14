# Clean-Room Style Specification: Engraving plate (`engraving-plate`)

- **Category:** `print-illustration`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room intaglio currency & antique encyclopedia plate
- **Source Licence Note:** Clean-room specification written from fine-line intaglio etching (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Ornate double-hairline ornamental frame with guilloche rosette corner medallions, fine cross-hatch sky lines, and central engraved emblem.

## 2. Default Palette & Mode
- **Default Mode:** `light` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Ivory parchment #f7f4eb, intaglio ink #1c2420, bank-note emerald #155e49.

## 3. Typography & Captions
- Display: Classic engraved uppercase + tracked mono captions.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Guilloche geometric rings counter-rotate smoothly like an ornate lock mechanism while cross-hatch light gleams diagonally across plate.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: bm_george, SFX: chime.
