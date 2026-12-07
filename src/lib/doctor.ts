import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, hasBin } from "./util.ts";
import { loadConfig } from "../project.ts";
import { resolveLlm } from "../providers/llm.ts";

export interface DoctorCheck { id: string; ok: boolean; label: string; hint?: string; required: boolean }

export function runDoctor() {
  const cfg = loadConfig();
  const home = process.env.HOME ?? "";
  const llm = resolveLlm(cfg.providers.llm);
  const piperOk = hasBin("piper") || existsSync(join(home, ".local/share/piper/venv/bin/piper"));
  const checks: DoctorCheck[] = [
    { id: "ffmpeg", ok: hasBin("ffmpeg") && hasBin("ffprobe"), label: "ffmpeg", hint: "sudo apt install ffmpeg", required: true },
    { id: "hyperframes", ok: existsSync(join(ROOT, "node_modules", ".bin", "hyperframes")), label: "HyperFrames renderer", hint: "run npm install in shorts-studio", required: true },
    { id: "chrome", ok: hasBin("google-chrome") || hasBin("chromium") || hasBin("chromium-browser"), label: "Chrome for rendering", hint: "install Google Chrome or Chromium", required: true },
    { id: "llm", ok: llm !== "mock" && (llm !== "anthropic" || !!process.env.ANTHROPIC_API_KEY), label: `Script writer (${llm})`, hint: "connect Claude, Gemini or an API key in Settings", required: true },
    { id: "tts", ok: cfg.providers.tts !== "silent" && (cfg.providers.tts !== "piper" || piperOk) && (cfg.providers.tts !== "elevenlabs" || !!process.env.ELEVENLABS_API_KEY) && (cfg.providers.tts !== "espeak" || hasBin("espeak-ng")), label: `Voice (${cfg.providers.tts})`, hint: "pick a voice engine in Settings (Piper is free)", required: true },
    { id: "image", ok: cfg.providers.image === "placeholder" || (cfg.providers.image === "openai" && !!process.env.OPENAI_API_KEY), label: `Images (${cfg.providers.image})`, hint: cfg.providers.image === "placeholder" ? "placeholder art is fine for drafts; upload your own images per scene" : "add your OpenAI key in Settings", required: false },
  ];
  return { checks, resolved: { llm, tts: cfg.providers.tts, image: cfg.providers.image }, ready: checks.filter(c => c.required).every(c => c.ok) };
}
