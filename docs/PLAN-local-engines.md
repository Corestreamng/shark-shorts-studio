# Plan: one studio, every machine, local-first

Status: approved 2026-12-08. Nothing in this plan is built yet except where marked **done**.

Decisions (2026-12-08):
- Order: voice first, then diagrams to the 8/10 bar, then hardware tiers and new styles.
- Licences: commercial-safe only. Non-commercial models are hidden, not just warned about.
- Disk: the user will free space on the laptop; the model store stays local by default.
- Test hardware: this laptop only for now. GPU and Mac tiers are built to spec and verified later.

## 1. Goal

shark-shorts-studio makes publish-ready explainers and AI shorts at the reference quality bar on any machine the user has:

| Tier | Example | What runs locally |
|---|---|---|
| **T0 Phone** | Android/iOS | The app is a remote for a studio engine (your PC/Mac on LAN or Tailscale) or a paid cloud. Review, script edits and publishing happen on the phone. |
| **T1 Business laptop** (CPU, iGPU, 8-16 GB RAM) | this machine: 4 cores, 15 GB, no dGPU | Everything for diagram, pixel and 3D-prop explainers (overnight is acceptable). Local LLM only small (≤4B) and slow; image and video generation impractical, so those route to a paid provider or are disabled. |
| **T2 Mac** (Apple Silicon, 16-128 GB unified) | M2/M3/M4 | LLM 8-32B (MLX), expressive TTS, images (FLUX-schnell class), short video clips (slow). |
| **T3 Gaming PC, 8-12 GB VRAM** | RTX 3060-4070 / RX 7700-7800 | LLM 8-14B, all TTS, images fast, 480p video clips, lip-sync. |
| **T4 Workstation, 16-24 GB+ VRAM** | RTX 4090/5090, RX 7900 XTX | 14B-class video at 720p, everything in parallel. |

Rules carried over from the project:
- No mock AI in tests. Live runs go against the local Claude CLI. Facts are web-checked before a script passes.
- Every frame must meet the reference quality bar (the look gate scores ≥ 8/10).
- **Local by default; a paid API is always optional, per feature, and confirmed before any spend (done for ElevenLabs/OpenAI).**
- **Commercial-safe by default.** Any model or asset whose licence forbids monetized use is off unless the user turns on "personal / non-commercial" mode, and the app says why.

## 2. Architecture changes

### 2.1 Hardware probe (`src/engine/hardware.ts`)
Detects once, caches to `~/.config/shark-shorts-studio/hardware.json`, re-probes on demand:
- **NVIDIA:** `nvidia-smi --query-gpu=name,memory.total,driver_version` → CUDA.
- **AMD:** `rocminfo` / `rocm-smi` on Linux → ROCm. On Windows, DirectML via `dxdiag`/WMI. Vulkan fallback via `vulkaninfo --summary`.
- **Apple:** `sysctl machdep.cpu.brand_string` + `hw.memsize` → Metal/MPS/MLX. Unified memory counts as VRAM at ~70%.
- **Intel/other:** CPU cores, RAM, AVX2/AVX-512, OpenVINO if present.
- **Disk:** free space at the model store.

It outputs a **tier** (T1-T4) plus per-backend flags: `cuda | rocm | metal | directml | vulkan | cpu`.

### 2.2 Capability manifest per provider
Each engine (LLM, TTS, aligner, image, video, lip-sync, music, 3D) declares what it needs:

```ts
{ id: "kokoro", feature: "tts", license: "Apache-2.0", commercial: true,
  backends: ["cpu","cuda","metal","directml"], minRamGB: 2, vramGB: 0, diskMB: 350,
  speed: { cpu: 0.4, cuda: 0.03, metal: 0.08 },   // seconds of compute per second of output
  install: { kind: "pip", pkg: "kokoro-onnx", models: [...sha256] } }
```

The router picks the best **installed, licence-allowed, hardware-capable** engine per feature, using the user's choice where one is set. It estimates wall time per video before a build and shows it, e.g. "≈ 2 h 40 min on this laptop", "≈ 9 min on the RTX PC".

### 2.3 Model manager
- Store at `~/.local/share/shark-shorts-studio/models` (relocatable to an external drive).
- Downloads are sha256-pinned. The licence is shown and accepted per model, recorded in `licenses.json`, and copied into the `out/` credits for each video that used it.
- Disk budget with an LRU "remove unused models" button.

### 2.4 Python sidecar
Most local AI is Python. One managed venv (`uv`, MIT/Apache) with per-backend wheels (CUDA, ROCm, CPU, MPS). The engine runs a small JSON-RPC worker (`sidecar/worker.py`) that keeps models warm between scenes. Node stays the orchestrator. The content-addressed build graph (**done**) already makes long jobs resumable.

### 2.5 Remote engine (phones, and "use my gaming PC from my laptop")
`server.ts` already serves the app. The changes:
- A pairing code, a token and HTTPS on LAN.
- A setup page for Tailscale (BSD-3) or ZeroTier for off-LAN access.
- A job queue that survives app disconnects, with push notifications when a build finishes.

A laptop can also offload single heavy features to a paired GPU box, e.g. video clips only.

### 2.6 UI that reflects the machine
- **Settings → This machine:**
  - The detected hardware and tier.
  - Per feature: the engine in use, whether it is local, paired or paid, and its licence badge.
  - Install/remove buttons with disk size, and an estimated time per 2-minute video.
- **Style picker:** each style shows whether it runs on this machine, the estimated time, and whether it needs the paired PC or a paid provider. Styles that can't run are greyed out with the reason.
- **Build sheet:** the time estimate and an "overnight OK" toggle. Low-priority mode keeps the laptop usable while building.
- **Phone:** the same screens. Engine-heavy actions say "runs on <paired machine>".

## 3. Feature-by-feature engines

Licences were checked against the projects' own statements where marked ✓; **verify the licence file in each repo before shipping**. NC = non-commercial; it is excluded from the default "commercial-safe" mode.

### 3.1 Script, art direction, beats, critique (LLM)
| | Engine | Licence | Notes |
|---|---|---|---|
| Runtime | **llama.cpp** | MIT | CUDA, ROCm, Metal, Vulkan (AMD/Intel on Windows), CPU. Covers every tier. |
| Runtime | **Ollama** | MIT | Easiest install; wraps llama.cpp. |
| Runtime | **MLX-LM** | MIT | Fastest on Apple Silicon. |
| Model | **Qwen3** (4B/8B/14B/32B, plus the VL variant for the look critic) | Apache-2.0 | Strong at JSON and code. VL handles local frame grading. |
| Model | **Mistral Small 3.x** (24B) | Apache-2.0 | T3/T4. |
| Model | **gpt-oss-20b** | Apache-2.0 | T3+/Mac 32 GB. |
| Paid | **Claude CLI / API** (primary today, **done**), OpenAI, Gemini | — | The diagram writer and the look critic are where a frontier model matters most. |

Fact-checking locally: self-hosted **SearXNG** (AGPL-3.0, run as a separate service, which keeps our code clean) for web search, plus **Kiwix** Wikipedia offline (GPL-3.0 app; content CC BY-SA). Facts still require a cited source; with offline-only sources QA warns "checked against offline Wikipedia".

Honest limit: on T1 a local 4B model cannot write the SVG+GSAP diagrams at the quality bar. Laptops use Claude (or a paired PC with ≥14B) for diagrams and the critic. Local models handle drafts, titles and metadata.

### 3.2 Voice (TTS), the priority fix
| | Engine | Licence | Runs on | Notes |
|---|---|---|---|---|
| Default | **Kokoro-82M** (kokoro-onnx) | Apache-2.0 ✓ | All tiers, about real-time on CPU | Much more natural than Piper. Fixed voices, no cloning. |
| Expressive | **Chatterbox** | MIT ✓ | T2-T4 (slow on CPU) | Emotion control and cloning of *your own* voice. The upstream repo is marked "retired research" (Aug 2026), so we pin a version and treat it as frozen. |
| Expressive | **Orpheus TTS** (3B) | Apache-2.0 | T3/T4, Mac 32 GB | Laughs, sighs, a natural cadence. Closest to the energetic delivery in the samples. |
| Expressive | **Dia** (Nari Labs) | Apache-2.0 | T3/T4 | Dialogue: two voices, non-verbal cues. Useful for host + sidecar formats. |
| Fallback | **Piper** (**done**) | MIT (original repo), GPL-3.0 (piper1-gpl) | Everything, including phones | Keep for low-end and on-device previews. |
| Paid | **ElevenLabs** (**done**), OpenAI TTS, Cartesia | — | | Best prosody. ElevenLabs gives exact word timings. |

Excluded by default (NC): XTTS-v2 (Coqui Public Model License) and F5-TTS pretrained weights (CC-BY-NC).

Delivery presets per style instead of one global pace (Piper at 1.45× sounds synthetic):

| Preset | Wording | Sentence pause | Measured on |
|---|---|---|---|
| *Measured* | Rick-style, about 2.2 words/s | short gaps | the Rick reference |
| *Brisk* | Virex/Vibecoding-style, near-continuous | about 0.3s, almost no gap ≥ 0.6s | the two Facebook samples (measured 2026-12-08) |
| *Chatty* | Ask Greg-style | about 0.45s | |

### 3.3 Word timing (captions, lip-sync, diagram cues)
| Engine | Licence | Notes |
|---|---|---|
| **whisper.cpp** | MIT | Every backend, including Metal and Vulkan. Word timestamps for any TTS that doesn't give them. |
| **faster-whisper** + **stable-ts** | MIT / MIT | More accurate word edges on CUDA/CPU. |
| **Montreal Forced Aligner** | MIT | Exact alignment to the known script; best for captions. |
| Paid | ElevenLabs timestamps (**done**) | |

### 3.4 Motion graphics and diagrams (the core explainer)
| | Engine | Licence | Notes |
|---|---|---|---|
| Renderer | **HyperFrames** (**done**) | Apache-2.0 ✓ | HTML → MP4 through Chrome. Works on every tier. |
| Animation | **GSAP** (**done**) | Free "Standard" licence, not open source ✓ | Free commercially, but it **prohibits use in no-code visual animation builders that compete with Webflow**, and Webflow can terminate it. AI-generated code is explicitly not a prohibited use, and we never expose a visual timeline editor. Risk: low but real. Mitigation: keep the kit's API small so we can swap the engine. |
| Animation (fallback) | **Anime.js v4** | MIT | Drop-in for the tween/timeline subset we use. |
| Animation (fallback) | **Motion** (motion.dev) | MIT | Alternative. |
| Math scenes | **Manim Community** | MIT | Equations and graph morphs at 3Blue1Brown quality; renders to transparent video layers. |
| Vector animation | **lottie-web** / **dotLottie** | MIT | Polished icons and micro-animations, frame-locked into HyperFrames. Lottie assets must be checked one by one: LottieFiles "free" ≠ free for commercial use. |
| Paid | Remotion company licence | — | Not recommended: it overlaps HyperFrames. |

Quality work the GPS run shows is still needed:
- The look gate averages 6.3/10, and redraws plateau at 6-7.
- The critic keeps citing tiny labels, overlaps and edge crowding.
- Next: code-level layout rules in kit.js, so these become constraints instead of more redraws. Concretely: a minimum label size of 28px at 1080w, a safe-area box, collision checks between label boxes, and a minimum stroke width.

### 3.5 Visual styles (one engine, several looks)
Each style is a direction preset, plus a scene kit, plus optional asset packs. The script still drives everything.

| Style | Like | How we build it | Tiers |
|---|---|---|---|
| **Live diagrams** (**done**, being polished) | Rick reference | SVG+GSAP by the LLM, art direction per video | All |
| **Pixel explainer** | Ask Greg | Pixel direction preset (OFL fonts: Press Start 2P, Silkscreen, VT323), `image-rendering: pixelated`, a crisp-step kit (`steps()` easing), a framed card layout, a pinned question header, 2-word kinetic bottom captions, an object mascot rig (CRT/robot) | All |
| **3D-prop explainer** | Virex | A reusable prop library made in **Blender** (GPL app; your renders are yours) via the Blender MCP you have: server, database, globe, phone, queue, rack, user. Fixed iso camera and lights, rendered to transparent PNG sequences/sprites per state. The LLM composes scenes from the props plus data chips, so it doesn't draw them. Live 3D alternative: **three.js** (MIT) loading glTF inside HyperFrames. | All (props pre-rendered once; a T1 runtime just composites) |
| **3D toon world + UI** | Vibecoding | Toon set + host in **Blender** (Rigify, GPL) or **Godot** (MIT, headless render; the Godot MCP is available too), with UI windows composited as HTML cards. Character motion from a small clip library (idle, point, shrug, walk). **Mixamo** is free but its licence is Adobe's, so check it; **Quaternius** animated characters are CC0. | T2+ for rendering; T1 overnight |
| **Realistic AI shorts** (mythic) | — | Image + video gen (3.6) with consistency locks (**done**) | T3/T4, Mac slow, T1 → paid |

Asset sources (commercial-safe): **Poly Haven** (CC0), **Kenney** (CC0), **Quaternius** (CC0), **ambientCG** (CC0), Google Fonts (OFL). Paid: Sketchfab licensed models, Meshy/Tripo/Rodin text-to-3D (Blender MCP `generate_3d`).

### 3.6 Images and video generation (realistic shorts)
| | Engine | Licence | Notes |
|---|---|---|---|
| Runtime | **ComfyUI** | GPL-3.0 (run as a separate process via its API) | Every model below. CUDA, ROCm, MPS, DirectML. |
| Runtime | **diffusers** | Apache-2.0 | In-process in the sidecar. |
| Runtime | **stable-diffusion.cpp** | MIT | Vulkan/Metal/CPU: AMD on Windows and laptops. |
| Runtime | **mflux** | MIT | FLUX on Apple MLX. |
| Image model | **FLUX.1-schnell** | Apache-2.0 | Fast; 4 steps. (FLUX.1-dev weights are NC, so excluded.) |
| Image model | **Qwen-Image** | Apache-2.0 | Best text-in-image of the open models. |
| Image model | **HiDream-I1** | MIT | High quality, heavy (T4). |
| Image model | **SDXL** + LoRAs | OpenRAIL++-M | Light (T3), with a huge ecosystem for character consistency. |
| Video model | **Wan 2.2** (5B TI2V; 14B on T4) | Apache-2.0 ✓ (check the official repo) | Best open video. The 5B variant runs about 720p on 12-24 GB. |
| Video model | **LTX-2.x** | LTX Community License ✓: free commercial use under $10M annual revenue | Fast; also generates audio. Not OSI open source. |
| Video model | **CogVideoX-2B** / **Mochi 1** | Apache-2.0 | Lighter alternatives. |
| Paid | Kling, Veo, Seedance, Sora via **Muapi** (the backend of Open-Higgsfield), fal.ai, Replicate | — | Per second of video; confirm sheet before spending. |

Excluded by default: HunyuanVideo (licence excludes the EU, UK and South Korea) and FLUX.1-dev (NC).

Laptop (T1) reality: one 5-second 480p Wan clip on CPU takes hours. T1 builds mythic videos only through a paired GPU or a paid provider; the UI says so up front.

### 3.7 Presenter / mascot
| | Engine | Licence | Notes |
|---|---|---|---|
| 2D rig (**done**) | Our SVG rig with word-timed jaw | ours | Upgrade to phoneme visemes using **Rhubarb Lip Sync** (MIT) or the aligner's phonemes. |
| Vector | **Rive** runtime | MIT runtime (the editor is proprietary, with a free tier) | Designer-made state machines (mood, gesture) driven by our beats. |
| Vector | **Lottie** | MIT | Simpler, baked-clip mascots. |
| Image→talking | **LatentSync** | Apache-2.0 | Lip-sync for an image/3D host clip. T3+. |
| Image→talking | **MuseTalk** | MIT code (check the bundled face models) | Real-time-ish on CUDA. |
| 3D | Blender rig rendered per pose/viseme sprite | GPL app; outputs yours | Virex/Vibecoding look. Pre-rendered so T1 can composite it. |
| Paid | HeyGen, Hedra, D-ID | — | |

Excluded: Wav2Lip (NC); LivePortrait's InsightFace models (NC). Characters must be original (see the legal note in the README).

### 3.8 Music and sound
| Engine/source | Licence | Notes |
|---|---|---|
| **ACE-Step** | Apache-2.0 | Local music generation, T3+. |
| **YuE** | Apache-2.0 | Songs/beds, heavier. |
| **Stable Audio Open** | Stability Community License (free under $1M revenue) | SFX and short loops. |
| Libraries | **Kenney audio** (CC0), **Freesound** (filter to CC0/CC-BY), **Sonniss GDC bundles** (royalty-free) | SFX: whooshes, ticks, pops synced to diagram cues. |
| Paid | Epidemic Sound, Artlist | Safest for monetized beds. Generated music from Suno/Udio carries ongoing legal risk; not recommended. |

Excluded: MusicGen weights (CC-BY-NC).

### 3.9 Encode and render speed
- **ffmpeg** (LGPL build) with the hardware encoder per machine: NVENC (NVIDIA), AMF (AMD Windows), VAAPI (AMD/Intel Linux), VideoToolbox (Mac), QSV (Intel); libx264 fallback.
- HyperFrames with Chrome GPU raster where available; parallel scene rendering scaled to core count.

## 4. Phases

Each phase ends with a live run (Claude CLI, no mocks) of two different topics, the look gate ≥ 8 and QA green.

1. **Voice (first; the most audible gap).** Kokoro provider plus pace presets per style, then whisper.cpp alignment for word timing. Acceptance: blind A/B against Piper on 3 samples, and caption timing within ±80 ms.
2. **Diagram quality to the bar.** Layout constraints in kit.js, label collision checks, the presenter glow lint fix. Acceptance: the GPS video and a second light-themed topic both average ≥ 8.
3. **Hardware probe, manifests, model manager, and the "This machine" UI.** Acceptance: correct detection on this laptop, plus at least one NVIDIA PC and one Mac you run.
4. **Pixel explainer style plus object mascot.** Acceptance: a 75s video in the spirit of Ask Greg, look gate ≥ 8.
5. **Blender prop library plus the 3D-prop explainer style.** Acceptance: the 7-levels-style progression video.
6. **Remote engine plus phone pairing.**
7. **Local image/video generation** (ComfyUI/diffusers, Wan 2.2, FLUX-schnell) with paid fallbacks, for realistic shorts.
8. **3D toon world style** (largest; after 5 proves the Blender pipeline).
9. **Music/SFX generation and cue-synced sound design.**

## 5. Risks
- **Disk:** this laptop has about 3.5 GB free. Kokoro (0.35 GB) and whisper base (0.15 GB) fit; Qwen3-8B (5 GB) and Wan (10-30 GB) don't. The model store needs to move to an external drive or a paired machine.
- **AMD on Windows** is the weakest backend. We rely on Vulkan (llama.cpp, stable-diffusion.cpp) and DirectML (ONNX); video models may only work via ROCm on Linux.
- **Licences drift.** Re-check every pinned model's licence on update; the manifest stores the licence URL and hash.
- **GSAP licence terms** are controlled by Webflow. Keep the Anime.js swap path tested.
- **Quality on T1-only setups** depends on Claude for diagrams; fully-offline laptop output will be visibly weaker, and the UI should say so.
