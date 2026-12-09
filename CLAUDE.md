# shark-shorts-studio
Node 22+, TypeScript run directly by Node (no build, no enums). Pipeline stages live in `src/pipeline/`, swappable providers in `src/providers/`, per-format prompts/themes in `formats/`.
- Test: `npm test`. Dry run: `npm run new -- howto "topic"` then `npm run run -- <slug>`.
- Compositions follow HyperFrames rules: timed elements need `data-start`/`data-duration`, one paused GSAP timeline on `window.__timelines["main"]`, no `Math.random`/`Date.now`.
- Never publish a `[mock]` script; QA fails it on purpose.
- script.json changes ONLY through `commitScript` (engine/history.ts). Pipeline state = content hashes in `manifest.json` (engine/graph.ts); a step is fresh iff its recorded input hashes equal the current ones.
  - `writeJson` must stay an in-place write: the Docker image links config/studio.local.json to the /data volume.
