<p align="center"><img src="branding/logo.svg" width="120" alt="Shark Shorts Studio logo"></p>

# Shark Shorts Studio

Made by [walshak](https://github.com/walshak) and [Corestreamng](https://github.com/Corestreamng).

Topic → fact-checked script → natural narration → animated video (live-drawn diagrams, presenters, read-along captions) → 1080x1920 MP4 → QA gate → publish kit.
One engine, used from a command line (CLI) or from the studio app (Linux, macOS, Windows, web, Android).
Formats: `explainer` (2-3 min, live diagrams), `howto`, `animated-story`, `stickman-doc`, `drama`, `mythic`.

[![CI](https://github.com/Corestreamng/shark-shorts-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/Corestreamng/shark-shorts-studio/actions/workflows/ci.yml)
CI renders a real video on Linux, macOS and Windows on every push. It also builds the web app, the Android app and the server image.

## Two ways to use it

| | Hosted service | Your own studio |
|---|---|---|
| What | People sign up and make videos in the browser or the Android app | The same engine, installed on your computer or server |
| Code | `saas/` around the engine | the engine and `app/` |
| Start | [cPanel](docs/RELEASE-CPANEL.md) or [Docker / Coolify](docs/RELEASE-VPS.md) | [Install](#install) |
| Settings | `saas/.env.example`, `saas/docker/.env.example` | `.env.example` |

All guides: [docs/README.md](docs/README.md). To release any version, see [Releases](#releases).

The rest of this page is about your own studio.

## Install

### Desktop app (easiest — Linux, macOS, Windows)

Download the installer from the [latest release](https://github.com/Corestreamng/shark-shorts-studio/releases/latest). It ships with the Flutter studio app **plus** the isolated Node.js, FFmpeg, and Python voice runtime — nothing needs to be installed separately, and voices/renderer download into your data folder on first use inside **Settings → Resources & models**:

- **Desktop studio + mobile server:** opening the app starts the built-in engine automatically on port `8787` (with LAN access enabled; copy the phone URL & token from **Settings → Connection**).
- **CLI included:** `shark-shorts-studio-cli`. The `.deb`, `.rpm` and `.msi` put it on your PATH for you. On macOS, AppImage or the `.tar.gz`, open the app → **Settings → Command line → Add to PATH** (or run `shark-shorts-studio-cli path add`); it adds that one command and nothing else, and **Remove from PATH** undoes it. Open a new terminal afterwards.
- **Linux:** `.deb`, `.rpm`, `.AppImage`, or `.tar.gz`
- **macOS:** `.dmg` for Apple silicon (`macos-arm64`) and Intel (`macos-x64`) (unsigned: right-click → **Open** on first launch)
- **Windows:** `.msi` (unsigned: click **More info → Run anyway** on SmartScreen)

The installers carry their own Node, Python, ffmpeg and renderer, kept separate from anything already on your computer: nothing is added to your PATH except the one CLI command, and your own `node`, `ffmpeg` and `python` are never used or replaced. Every installer is installed and run on a clean machine in CI (with the system PATH stripped) after each release. Licences and the GPL source offer for the bundled ffmpeg and espeak-ng are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### From source / CLI / server

You need:
- **Node.js 22.19+** ([nodejs.org](https://nodejs.org)).
- **ffmpeg**: Linux `sudo apt install ffmpeg` · macOS `brew install ffmpeg` · Windows `winget install Gyan.FFmpeg`.
- **Python 3.10 to 3.13**, for the local voice (3.14 is not supported yet): macOS `brew install python@3.12` · Windows `winget install Python.Python.3.12` · Linux usually has it (`sudo apt install python3-venv`).
- **A script writer**: [Claude Code](https://claude.com/claude-code), logged in (recommended; it also fact-checks on the web), or an API key you add later in Settings (Anthropic, Gemini, OpenAI).
- Google Chrome or Chromium is recommended. Without it, the renderer downloads its own browser.

Get the code, either way:

```bash
git clone https://github.com/Corestreamng/shark-shorts-studio.git && cd shark-shorts-studio
# or: download "Source code" from https://github.com/Corestreamng/shark-shorts-studio/releases/latest, unpack it, cd into it
```

Then:

```bash
npm install
npm run setup      # local voice (Kokoro, ~340 MB) + the studio app; safe to re-run; resumes downloads
npm run doctor     # every line should be ✓
```

`npm run setup -- --small` uses the half-size voice model (~180 MB, same voices). Use `--voice none` to skip the local voice, or `--app build` to build the app with your own Flutter.
Settings are optional: type your keys in the app, or `cp .env.example .env` and fill in what you need ([docs/SETTINGS.md](docs/SETTINGS.md)).
Models live outside the repo: Linux `~/.local/share/shark-shorts-studio`, macOS `~/Library/Application Support/shark-shorts-studio`, Windows `%LOCALAPPDATA%\shark-shorts-studio`. Set `SHARK_SHORTS_STUDIO_DATA` to put them elsewhere, e.g. an external drive.

## Make a video (CLI)

```bash
npm run new -- explainer "why GPS satellites would drift 10 km a day without relativity" --style night-lab
npm run run -- <slug>            # every step; the video lands in projects/<slug>/out/
npm run studio -- list
```

Steps run individually with `npm run studio -- <script|voice|visuals|look|compose|render|qa|meta> <slug> [--force]`.
Each project is a folder: `brief.json → script.json → timing.json + audio/ → assets/ → video/ (HyperFrames project) → out/`.
Edit any file in it (e.g. a line in `script.json`) and run again: only the steps affected by the change rebuild.

## The studio app (web, Android)

```bash
npm run serve              # this computer: open the printed link
npm run serve -- --lan     # also reachable from phones on the same Wi-Fi
```

The app walks you through Script, Voice, Pictures, Video, Publish, always showing the next action. It's the same engine as the CLI, so the results are identical.

**Phone:** install `shark-shorts-studio.apk` from the [latest release](https://github.com/Corestreamng/shark-shorts-studio/releases/latest), or just open the printed link in the phone's browser. Enter the server address and token on the connect screen. The phone needs a running engine, either of:
- **Your own server, reachable from anywhere** (recommended): the Docker image runs the same engine on any always-on machine (home PC, mini PC, a cheap VPS), and the phone connects to it over the internet. See [docs/SERVER.md](docs/SERVER.md).
- **On the phone itself (Android, experimental):** see [docs/TERMUX.md](docs/TERMUX.md).

## Releases

Set the version once for everything, commit, then release what you need. Every command runs the tests first and stops if one fails.

```bash
npm run set-version -- 0.6.0
```

| Release | Command | Gives | Guide |
|---|---|---|---|
| Service on cPanel | `npm run release:cpanel -- https://your-domain` | a `.tar.gz` that one command installs on the server, and the Play Store app | [RELEASE-CPANEL.md](docs/RELEASE-CPANEL.md) |
| Service with Docker or Coolify | `npm run release:vps -- https://your-domain` | two images, and the Play Store app. Coolify can also build from the repository | [RELEASE-VPS.md](docs/RELEASE-VPS.md) |
| Self-host studio | `npm run release:selfhost` | a tag; GitHub then publishes the desktop installers, APK, web app and server image | [RELEASE-SELFHOST.md](docs/RELEASE-SELFHOST.md) |
| Android app only | part of the first two | `dist/shark-shorts-<version>.aab` | [ANDROID.md](docs/ANDROID.md) |

## How the flow stays correct
Every step records a content hash of each of its inputs (`projects/<slug>/manifest.json`). A step is fresh only if all current input hashes match,
so nothing runs twice and nothing stays stale. `npm run studio -- plan <slug>` and `trace <slug> <node>` expose this from the terminal.
The QA gate also decodes real frames (every scene, plus frame 0 for the thumbnail) and verifies the voice was built from the current script.

## Explainer-video styles (doorlessai/explainer-video)

The film styles are wrapped live from the MIT-licensed [doorlessai/explainer-video](https://github.com/doorlessai/explainer-video) repository instead of copying its scenes into this tree.
`npm run setup` clones it into `~/.cache/doorlessai/explainer-video` and runs `npm install` there (override the location with `EXPLAINER_ROOT`); `npm run explainer:setup` does just that step.
Each project in an explainer style is authored as one continuous `video/film.html` by your chosen script writer, using the explainer-video skill, the chosen style's `STYLE.md` and its reference demo as the quality bar. If you put your own picture or clip on a scene, the video is drawn scene by scene in that look instead, because a continuous film cannot show your file.
It is linted and validated in headless Chrome for both 16:9 and 9:16 before rendering; the style's palette and typography still drive the pipeline theme, voice and prompts.

The sample generator below is separate: it always uses the OpenAI-compatible endpoint in `.env`, with no fallback:

```bash
OPENAI_BASE_URL=http://127.0.0.1:31415/v1
OPENAI_API_KEY=...
OPENAI_MODEL=auto
```

Generate 5-second 480p samples on random topics and random styles from the catalog:

```bash
npm run explainer:samples -- --n 5 --seed 42 --out out/explainer-samples
```

Each sample writes `index.html`, `clip.mp4` (854×480 or 480×854, H.264), `poster.png` and `result.json` with the model route and validation metrics. Useful flags: `--style <id>` / `--topic "..."` (repeatable), `--aspect 9:16`, `--max-attempts 5`, `--force` (regenerate), `--only <slug>` (rerun one entry of an existing seeded batch), and `--help`.

The wrapper prompt encodes the upstream skill, `STYLE.md`, a reference-demo excerpt and hard-won API rules: paint the canvas background yourself (Canvas2D rejects CSS gradient strings), keep text inside `stage.safe` on both aspects with fixed headline/subject/caption bands so boxes never collide, draw all words through `st.drawText`/`st.drawCaptions`, and actually render 3D worlds every frame (`world.renderToStage(stage)` for `createPhysicalWorld`, `three.render()` for `createThreeStage`). Static lint rejects unrendered 3D worlds, raw `ctx.fillText`, bare `three` imports without an importmap and CSS-gradient canvas colors; runtime validation samples both aspects for JS errors, blank/frozen frames, sparse scenes, text collisions and out-of-frame text, and repair feedback names the exact overlapping labels, undefined identifiers and 3D rendering mistakes to fix.

## Providers (config/studio.local.json, git-ignored)

| Slot | Free / cheap | Paid |
|---|---|---|
| llm | `auto` (default: the first that works of Claude Code, Anthropic key, Gemini key, OpenAI key, then the other command-line tools), `claude-cli` (your Claude plan), `gemini` (API key) / `gemini-cli`, `openai` with a local server (Ollama, LM Studio), `opencode`, `codex`, `aider`, `command`, `mock` (tests only) | `anthropic`, `openai` (API key) |
| tts | `auto` (default: Kokoro if installed), `kokoro` (free, natural; `npm run setup`), `piper` (free, lightest), `espeak` | `elevenlabs` (exact word timings) |
| image | `placeholder` (generated art) or drop `assets/<sceneId>.png\|mp4` | `openai`, `gemini`, or `auto` (whichever has a key) |

Voices: Kokoro-82M (Apache-2.0: free for monetized videos) has 28 English narrators (US/UK, female/male). Pick one under Settings → Voice and hear it before saving, or set `voice.kokoroVoice` (e.g. `am_michael`, or a blend `af_heart:0.6,am_michael:0.4`).
Piper (optional): `pip install piper-tts` into the setup's venv, put a voice `.onnx` from `huggingface.co/rhasspy/piper-voices` in `<data folder>/voices/piper/`, and set `voice.piperModel`. Check each voice's licence before monetizing.

## Rendering notes
The render step uses a system Chrome/Chromium/Edge when it finds one (override with `HYPERFRAMES_BROWSER_PATH`) and keeps HyperFrames' cache in the data folder (override with `HYPERFRAMES_CACHE_DIR`).
Platform check: `node scripts/smoke.ts` renders a short test video end to end. It uses an offline stand-in script, so it tests the machine, not quality.

## The QA gate (qa.json)
Blocks on: `[mock]` scripts, wrong resolution, missing audio, duration mismatch. Warns on: weak hook, filler openers,
begging CTAs, long scenes, loudness off -14 LUFS, runtime outside the format's target.

## Monetization rules this pipeline is built around
- Original scripts and a consistent voice/style. Platforms demonetize mass-produced, repetitive or reused content.
- Realistic AI visuals (the `mythic` format) → turn on the platform's synthetic-content disclosure (`out/publish.md` reminds you).
- No third-party music or footage unless licensed; put licensed beds in `assets/music/`.
- Judge every video by the retention graph, not views: fix the first big drop.

## Roadmap
[docs/ROADMAP.md](docs/ROADMAP.md).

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

## Long-form diagram explainers

The `night-lab` style ("Live diagrams") makes 2-3 minute explainers in which every scene is a diagram Claude writes as SVG + GSAP, timed to the exact spoken words. The bar it is validated against is a top creator's science explainer (`references/`, git-ignored). The engine copies that video's craft, not its look.

| Capability | CLI | App |
|---|---|---|
| Art direction from the script (light/dark, palette, fonts, backdrop). Contrast is measured and repaired in code | `direct <slug> [--light\|--dark]` | Pictures → Art direction |
| Presenter: an original rigged character (lip-sync, blinks, moods, gestures, props) or your own image, staged per scene by a director pass (off / aside / host / subject) | `presenters`, `presenter default <name>`, `presenter <slug> <name\|none\|default>`, `presenter add <name> <img>` | Settings → Presenter, Pictures → Presenter chip |
| Narration pace (speed, pause between sentences, beat after each scene, word budget), with a spoken sample | `pace [--speed 1.45 --pause .3 --tail .35] [--save\|--reset]` | Settings → Narration pace |
| Look gate: real frames of every scene, HyperFrames checks, the page's runtime errors, and a vision critic; weak scenes are redrawn and a redraw is kept only if it scores higher | `look <slug> [--n 2]` | (runs inside Build) |

Pace defaults were measured against the reference: it speaks at about 2.2 words/s with short, frequent gaps (median about 0.55s, none over 1s). Piper at length-scale 1.45 with 0.3s sentence pauses gives about 2.5 words/s with no gap over 1s, and about 2.0 words/s overall. Scripts are budgeted from that rate.

Presenters: the built-in characters (Dex, Nova, Otto, Juno, Chalk) are original designs. Do not upload images of characters you don't own, such as cartoon or TV characters. They are copyrighted and usually trademarked, and monetized videos using them get claimed or taken down.

Claude usage limits: when the plan's limit is hit, stages stop with the reset time, keep everything already made, and resume where they left off on the next run.

## Credits

Shark Shorts Studio is made by **walshak** ([github.com/walshak](https://github.com/walshak)) and **Corestreamng** ([github.com/Corestreamng](https://github.com/Corestreamng)).
Source: [walshak/shark-shorts-studio](https://github.com/walshak/shark-shorts-studio) · [Corestreamng/shark-shorts-studio](https://github.com/Corestreamng/shark-shorts-studio). Releases and CI run on the Corestreamng repository.
The logo is original artwork in [`branding/`](branding/); `branding/make-icons.sh` regenerates every app icon from it.
Third-party engines (HyperFrames, GSAP, Kokoro, ffmpeg, Flutter) keep their own licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
