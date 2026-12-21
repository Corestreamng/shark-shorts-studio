import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { IS_MAC, IS_WIN, chromePath, hyperframesCmd, kokoroFiles, piperManagedBin, venvBin } from "./paths.ts";
import { browserStatus } from "../resources.ts";
import { ROOT, hasBin } from "./util.ts";
import { loadConfig } from "../project.ts";
import { activeModelOf, resolveLlm } from "../providers/llm.ts";
import { explainerRepoStatus } from "../explainer/repo.ts";

export interface DoctorCheck { id: string; ok: boolean; label: string; hint?: string; required: boolean }

export function runDoctor() {
  const cfg = loadConfig();

  const llm = resolveLlm(cfg.providers.llm);
  const llmModel = activeModelOf(llm).model;
  const piperOk = !!piperManagedBin() || hasBin("piper") || existsSync(venvBin("piper")) || existsSync(join(homedir(), ".local/share/piper/venv/bin/piper"));
  const os = IS_WIN ? "win" : IS_MAC ? "mac" : "linux";
  const install = (pkg: Record<string, string>) => pkg[os];
  const chromeOk = !!chromePath() || browserStatus().source !== "missing";
  const explainer = explainerRepoStatus();
  const checks: DoctorCheck[] = [
    { id: "ffmpeg", ok: hasBin("ffmpeg") && hasBin("ffprobe"), label: "ffmpeg", hint: install({ linux: "sudo apt install ffmpeg  (Fedora: sudo dnf install ffmpeg)", mac: "brew install ffmpeg", win: "winget install Gyan.FFmpeg" }), required: true },
    { id: "hyperframes", ok: !!hyperframesCmd(), label: "HyperFrames renderer", hint: "run npm install in shark-shorts-studio", required: true },
    { id: "chrome", ok: chromeOk, label: "Chrome for rendering and the look review", hint: install({ linux: "install Google Chrome or Chromium (or download in Resources → Renderer browser)", mac: "brew install --cask google-chrome (or download in Resources)", win: "winget install Google.Chrome (or download in Resources)" }), required: false },
    { id: "explainer-video", ok: explainer.ready, label: `Explainer-video styles (${explainer.root})`, hint: "run npm run explainer:setup (or npm run setup) to clone and install doorlessai/explainer-video", required: false },
    { id: "llm", ok: llm !== "mock" && (llm !== "anthropic" || !!process.env.ANTHROPIC_API_KEY), label: llmModel ? `Script writer (${llm} · ${llmModel})` : `Script writer (${llm})`, hint: "connect Claude, Gemini or an API key in Settings", required: true },
    { id: "tts", ok: cfg.providers.tts !== "silent" && (cfg.providers.tts !== "piper" || piperOk) && (cfg.providers.tts !== "kokoro" || !!kokoroFiles()) && (cfg.providers.tts !== "elevenlabs" || !!process.env.ELEVENLABS_API_KEY) && (cfg.providers.tts !== "espeak" || hasBin("espeak-ng")), label: `Voice (${cfg.providers.tts})`, hint: cfg.providers.tts === "kokoro" ? "run npm run setup to install the Kokoro voice" : "run npm run setup (installs the free Kokoro voice), or pick a voice engine in Settings", required: true },
    { id: "image", ok: cfg.providers.image === "placeholder" || (cfg.providers.image === "openai" && !!process.env.OPENAI_API_KEY), label: `Images (${cfg.providers.image})`, hint: cfg.providers.image === "placeholder" ? "placeholder art is fine for drafts; upload your own images per scene" : "add your OpenAI key in Settings", required: false },
  ];
  return { checks, resolved: { llm, llmModel, tts: cfg.providers.tts, image: cfg.providers.image }, ready: checks.filter(c => c.required).every(c => c.ok) };
}
