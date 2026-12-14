# Clean-Room Style Specification: LiDAR survey (`lidar-survey`)

- **Category:** `retro-screens-tech`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by clean-room airborne/spatial point-cloud elevation scan
- **Source Licence Note:** Clean-room specification written from geospatial LiDAR rendering (behaviour specification written cleanly from functional requirements; no source code, prompts, or artwork copied)

## 1. Visual Medium & Aesthetic
Isometric grid of elevation-colored point cloud dots forming terrain ridges crossed by a bright laser fan sweep plane and elevation scale key.

## 2. Default Palette & Mode
- **Default Mode:** `dark` (respects user `styleOptions.mode`, `ground`, `ink`, `accent`, `accent2` with automatic contrast repair)
- **Colours:** Void black #07090e, cool low-elevation indigo #6366f1, mid cyan #22d3ee, peak coral #fb7185.

## 3. Typography & Captions
- Display: IBM Plex Mono, Label: IBM Plex Mono.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Laser scan line sweeps back and forth over terrain matrix lighting up point-cloud rings in waves as peaks ripple dynamically.
- **Deterministic Preview Requirements:** 480w x 854h, 5.0 s, 24 fps, zero `Math.random`, zero infinite GSAP loops, all `at(i)` cues < 15, continuous visible change achieving `motion >= 0.30` and `longestHold <= 1.5s`.

## 5. Audio & Voice Defaults
- Voice: am_adam, SFX: tech.
