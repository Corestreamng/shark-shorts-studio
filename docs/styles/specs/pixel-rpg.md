# Clean-Room Style Specification: Pixel RPG (`pixel-rpg`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by retro desktop CRT hardware explainers and 16-bit console HUD framing
- **Source Licence Note:** Clean-room specification written from retro desktop & HUD visual grammar

## 1. Visual Medium & Aesthetic
- Persistent atmospheric dark-teal wood-paneled studio desk environment (`motif: "retro-desk"`): skyline night window on the left, beige retro CRT monitor centerpiece, wooden desk edge with colorful diskettes, and sticky top dual-line topic marquee placard.
- Main slide content lives inside translucent dark-slate DOS/terminal windows (`K.termWindow`) framed by bright mint corner L-brackets (`C:\STUDIO> ...`) housing spec tables (`K.specSheet` + `K.rubberStamp`), dual hardware comparisons (`K.chip` + 3-zone `K.gauge`), dual-fan GPU units (`K.gpuCard`), vertical thermometers (`K.thermometer`), and check shield toggles (`K.shieldCard`).

## 2. Default Palette & Mode
- **Default Mode:** `dark` (night studio `#071c1e`, crisp white ink `#f8fafc`, mint highlight `#86efac`, amber `#fbbf24`)
- **Colours:** Room `#051719` -> `#0f3335`, Desk `#442d1a`, Window `#0d1522`, Highlights `#86efac` & `#fbbf24`.

## 3. Typography & Captions
- Display/Captions: `Archivo Black` (`captionStyle: "arcade-outline"`), Terminal/Labels: `IBM Plex Mono`.
- Chunky uppercase lower-third captions with thick extruded black border shadow (`#070b12`), optional speaker tag dot (`■ SPEAKER`), and mint active word highlights.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Corner-bracketed modal rises cleanly over the studio CRT stage while silicon die chips pulse and dual green/yellow/red analog arc gauge needles sweep across percentages (`motion >= 0.30`, `longestHold <= 1.5s`, 480w, 24 fps, 5.0 s).

## 5. Audio & Voice Defaults
- Voice: `am_adam`, SFX: `8bit`.
