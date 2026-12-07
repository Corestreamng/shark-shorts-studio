# shorts-studio

Script → voice → visuals → HyperFrames composition → 1080x1920 MP4 → QA gate → publish kit.
Formats: `howto`, `animated-story`, `mythic`.

```bash
npm install
npm run doctor
npm run new -- howto "how to peel garlic in 10 seconds"
npm run run -- <slug>          # all stages; outputs in projects/<slug>/out/
npm run studio -- list
```

Stages run individually with `npm run studio -- <script|voice|visuals|compose|render|qa|meta> <slug> [--force]`.
Each project is a folder: `brief.json → script.json → timing.json + audio/ → assets/ → video/ (HyperFrames project) → out/`.
Edit any intermediate file (e.g. rewrite a line in `script.json`) and rerun from that stage with `--force`.

## The studio app (web + Android)
```bash
cd app && flutter build web --release --no-web-resources-cdn   # once; bundles CanvasKit + fonts so it works offline
cd .. && npm run serve -- --lan                                  # prints a link with your token
```
Open the printed link on this computer or on a phone on the same Wi-Fi. The app guides you Script, Voice, Pictures, Video, Publish,
always showing the next action. Edit any scene and only the affected steps rebuild; "Why?" shows the chain from your edit to each stale step;
"Edit with AI" proposes a reviewed diff scoped to the scenes you pick; History restores any earlier script.
Android: `cd app && flutter build apk`, then enter the server address and token on the connect screen.

## How the flow stays correct
Every step records a content hash of each of its inputs (`projects/<slug>/manifest.json`). A step is fresh only if all current input hashes match,
so nothing runs twice and nothing stays stale. `npm run studio -- plan <slug>` and `trace <slug> <node>` expose this from the terminal.
The QA gate also decodes real frames (every scene, plus frame 0 for the thumbnail) and verifies the voice was built from the current script.

## Providers (config/studio.local.json, git-ignored)

| Slot | Free / cheap | Paid |
|---|---|---|
| llm | `auto` (default: API key → `claude` CLI → Gemini key → `gemini` CLI → mock), `claude-cli` (your Claude plan), `gemini` (API key) / `gemini-cli`, `manual`, `mock` | `anthropic` (API key) |
| tts | `piper` (free, offline), `espeak` | `elevenlabs` (exact word timings) |
| image | `placeholder` (generated art) or drop `assets/<sceneId>.png\|mp4` | `openai` |

Piper setup (Linux): venv at `~/.local/share/piper/venv` with `pip install piper-tts`, plus a voice `.onnx` from
`huggingface.co/rhasspy/piper-voices`; set `voice.piperModel`. Check each voice's license before monetizing.

## Rendering notes
HyperFrames refuses a group-writable `~/.cache`; the render stage uses `~/.local/share/hyperframes` and the system
Chrome automatically (override with `HYPERFRAMES_CACHE_DIR` / `HYPERFRAMES_BROWSER_PATH`).

## The QA gate (qa.json)
Blocks on: `[mock]` scripts, wrong resolution, missing audio, duration mismatch. Warns on: weak hook, filler openers,
begging CTAs, long scenes, loudness off -14 LUFS, runtime outside the format's target.

## Monetization rules this pipeline is built around
- Original scripts and a consistent voice/style. Platforms demonetize mass-produced, repetitive or reused content.
- Realistic AI visuals (the `mythic` format) → turn on the platform's synthetic-content disclosure (`out/publish.md` reminds you).
- No third-party music or footage unless licensed; put licensed beds in `assets/music/`.
- Judge every video by the retention graph, not views: fix the first big drop.

## Roadmap
Kokoro TTS provider · image-to-video provider for the mythic format · Whisper alignment for non-ElevenLabs word timings ·
batch topic queue · analytics log feeding back into prompts.

## Quality tools (CLI and app share one engine)

| Capability | CLI | App |
|---|---|---|
| Independent 100-point review (8 dimensions, fixable issues) | `review <slug>` | Script → Quality review |
| Apply review fixes as a reviewed diff | `fix <slug> [--apply]` | "Fix N main issues" / "Fix this" |
| Best-of-N versions, blind-scored | `variants <slug> --n 3`, `use <slug> v2` | "Try 3 versions" → Use |
| Continuity locks (identical look across scenes) | `locks <slug>` | Script → Keep the look consistent |
| Paid-run confirmation (ElevenLabs/OpenAI) | `--yes`, `estimate <slug>` | Confirm sheet before any spend |
| Pacing benchmark against a reference | `reference`, `benchmark` | Publish → Pacing benchmark |
| Prompt regression eval | `npm run eval` | — |

Facts: every real-world claim is checked on the live web (Claude Code with search); "verified" requires a cited https source, and any false or unverified claim blocks a pass. Without a web-capable AI the review falls back to memory and QA warns.

Rules the writer follows live in `formats/craft.md`; the judge's rubric is `formats/rubric.md`.
