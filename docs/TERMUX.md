# Engine on the phone itself (Android, Termux) — in progress

Status: **not verified yet.** Until this page says otherwise, run the engine on a computer or a server ([SERVER.md](SERVER.md)) and use the phone app as the remote.

The goal: the same engine running inside [Termux](https://termux.dev) on the phone, with the app connecting to `http://127.0.0.1:8787`. The open questions being tested on an Android emulator and a real phone:

| Piece | Termux package | Open question |
|---|---|---|
| Node 22.19+ | `nodejs` | none expected |
| ffmpeg | `ffmpeg` | none expected |
| Renderer browser | `chromium` (x11-repo) | headless rendering speed and memory on a phone |
| Kokoro voice | `python` + onnxruntime | onnxruntime wheels for Android; fallback is a paid voice or espeak |
| Script writer | Claude Code CLI or an API key | CLI support on Android; an API key works regardless |

Expect long renders: a 2-minute explainer may take an hour or more on a phone.
