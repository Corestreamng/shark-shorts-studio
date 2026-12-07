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
