import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { IS_MAC, IS_WIN, chromePath, hyperframesCmd, kokoroFiles, piperManagedBin, venvBin } from "./paths.ts";
import { browserStatus } from "../resources.ts";
import { ROOT, hasBin } from "./util.ts";
import { loadConfig } from "../project.ts";
import { activeModelOf, listProviders, resolveLlm } from "../providers/llm.ts";
import { hasConfiguredImageGenerator, videoProviderStatus } from "../providers/image.ts";
import { explainerRepoStatus } from "../explainer/repo.ts";

export interface DoctorCheck { id: string; ok: boolean; label: string; hint?: string; required: boolean }

export function runDoctor() {
  const cfg = loadConfig();

  const llm = resolveLlm(cfg.providers.llm);
  const llmModel = activeModelOf(llm).model;
  const providers = listProviders(cfg.providers.llm);
  const readyProviders = providers.filter(p => p.available);
  const hasWeb = readyProviders.some(p => p.web);
  const hasVision = readyProviders.some(p => p.vision);
  const hasImageGen = hasConfiguredImageGenerator(cfg.providers.image);
  const videoSlot = videoProviderStatus();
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
    { id: "llm-vision", ok: hasVision, label: hasVision ? `Frame review AI (${readyProviders.filter(p => p.vision).map(p => p.id).join(", ")})` : "Frame review AI (none with vision)", hint: "connect Claude CLI, Anthropic, Gemini API, or an OpenAI vision key for automated look review", required: false },
    { id: "tts", ok: cfg.providers.tts !== "silent" && (cfg.providers.tts !== "piper" || piperOk) && (cfg.providers.tts !== "kokoro" || !!kokoroFiles()) && (cfg.providers.tts !== "elevenlabs" || !!process.env.ELEVENLABS_API_KEY) && (cfg.providers.tts !== "espeak" || hasBin("espeak-ng")), label: `Voice (${cfg.providers.tts})`, hint: cfg.providers.tts === "kokoro" ? "run npm run setup to install the Kokoro voice" : "run npm run setup (installs the free Kokoro voice), or pick a voice engine in Settings", required: true },
    { id: "image", ok: cfg.providers.image === "placeholder" || hasImageGen, label: hasImageGen ? `Images (${cfg.providers.image} ready)` : `Images (${cfg.providers.image} — copyable prompts ready)`, hint: hasImageGen ? undefined : "add OPENAI_API_KEY or GEMINI_API_KEY to auto-generate static images, or copy each scene's full-context prompt in the Pictures step", required: false },
    { id: "video-slot", ok: true, label: videoSlot.enabled ? `Video model (${videoSlot.label})` : "Video model slot (static mode · off)", required: false },
  ];
  return {
    checks,
    resolved: { llm, llmModel, tts: cfg.providers.tts, image: cfg.providers.image, videoProvider: videoSlot.id },
    capabilities: { web: hasWeb, vision: hasVision, imageGen: hasImageGen, videoGen: videoSlot.enabled },
    ready: checks.filter(c => c.required).every(c => c.ok),
  };
}
