# Clean-Room Style Specification: Telestrator (`telestrator`)

- **Category:** `news-social`
- **Engine:** `code` (100% deterministic SVG/HTML + GSAP motion, zero video-generation models)
- **Provenance / Method:** `clean-room` — inspired by tactile paper-cutout sports broadcast tactical analysis overlays
- **Source Licence Note:** Clean-room specification written from broadcast paper-cutout & pitch-telemetry conventions

## 1. Visual Medium & Aesthetic
- Warm cream sky upper zone (`~32%` height) separated from a full-bleed striped tactical pitch (`K.pitch`, deep navy `#183354` or mowed olive turf `#2d4c23`) by a perforated scalloped paper horizon tear (`motif: "match-pitch"`).
- Scoreboards, KPI blocks, and player cards sit inside perforated postage-stamp paper cutouts (`K.stampCard`) with soft cast drop shadows.
- Player actors use either perforated square stamps (`K.token` `kind: "stamp"`) or circular double-ringed crests (`K.token` `kind: "badge"`) with grounded oval shadows, yellow target rings, and curved tapered pass/run vectors (`K.tacticalArrow`).

## 2. Default Palette & Mode
- **Default Mode:** `light` (warm cream sky/paper ground `#efeadd` paired with dark ink navy `#14213d` and crimson `#b91c1c` focus)
- **Colours:** Ground `#efeadd`, Ink `#14213d`, Accent `#b91c1c`, Accent2 `#2e2560`, Pitch `#183354`, Target halo `#fde047`.

## 3. Typography & Captions
- Display/Values: `Oswald`, Labels: `IBM Plex Mono`, Captions: `Inter` (`captionStyle: "paper-card"`).
- Lower-third crisp cream paper card (`#faf7f0`, dark navy border, soft shadow) where spoken words illuminate in crimson (`var(--accent)`) with thick underline cue.

## 4. Motion Grammar & 5-Second Preview Behaviour
- Postage-stamp stat card glides cleanly with subtle spring scale; tactical target badge sweeps across half-spaces alongside animated curved run-route arrow and opponent shift (`motion >= 0.30`, `longestHold <= 1.5s`, 480w, 24 fps, 5.0 s).

## 5. Audio & Voice Defaults
- Voice: `bm_george`, SFX: `whistle`.
