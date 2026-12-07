import { existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { makeSilence, probeDuration } from "../lib/media.ts";
import { run } from "../lib/util.ts";
import type { Word } from "../types.ts";

export interface SceneVoice { file: string; duration: number; words: Word[] /* relative to scene start */ }
export interface TtsOpts { voiceId: string; wordsPerSecond: number; language: string; piperModel?: string }

export async function synthesize(provider: string, text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  switch (provider) {
    case "silent": return silent(text, outBase, o);
    case "elevenlabs": return elevenlabs(text, outBase, o);
    case "espeak": return espeak(text, outBase, o);
    case "piper": return piper(text, outBase, o);
    default: throw new Error(`Unknown tts provider "${provider}" (silent | espeak | piper | elevenlabs)`);
  }
}

/** Distribute words across a duration proportional to their length (+ punctuation pauses). */
export function estimateWords(text: string, duration: number): Word[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const weight = (t: string) => t.replace(/[^\p{L}\p{N}]/g, "").length + 2 + (/[.!?]$/.test(t) ? 3 : /[,;:]$/.test(t) ? 1.5 : 0);
  const total = tokens.reduce((a, t) => a + weight(t), 0);
  let cur = 0;
  return tokens.map(t => {
    const d = (weight(t) / total) * duration;
    const w = { text: t, start: cur, end: cur + d };
    cur += d;
    return w;
  });
}

async function silent(text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  const n = text.trim().split(/\s+/).length;
  const duration = Math.max(1.4, n / o.wordsPerSecond);
  const file = outBase + ".wav";
  makeSilence(file, duration);
  return { file, duration, words: estimateWords(text, duration) };
}

async function espeak(text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  const file = outBase + ".wav";
  run("espeak-ng", ["-v", o.language, "-s", "165", "-w", file, text]);
  const duration = probeDuration(file);
  return { file, duration, words: estimateWords(text, duration) };
}

function piperBin() {
  if (process.env.PIPER_BIN) return process.env.PIPER_BIN;
  const venv = `${process.env.HOME}/.local/share/piper/venv/bin/piper`;
  return existsSync(venv) ? venv : "piper";
}

async function piper(text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  const model = o.piperModel ?? process.env.PIPER_MODEL;
  if (!model) throw new Error("Set voice.piperModel in config/studio.local.json (path to a Piper .onnx voice).");
  const file = outBase + ".wav";
  const r = spawnSync(piperBin(), ["--model", model, "--output_file", file], { input: text, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`piper failed: ${r.stderr?.slice(-500)}`);
  const duration = probeDuration(file);
  return { file, duration, words: estimateWords(text, duration) };
}

async function elevenlabs(text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is not set.");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${o.voiceId}/with-timestamps`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL ?? "eleven_multilingual_v2", output_format: "mp3_44100_128" }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json() as { audio_base64: string; alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } };
  const file = outBase + ".mp3";
  writeFileSync(file, Buffer.from(j.audio_base64, "base64"));
  const duration = probeDuration(file);
  const a = j.alignment;
  if (!a) return { file, duration, words: estimateWords(text, duration) };
  // Collapse character alignment into words.
  const words: Word[] = [];
  let cur = "", start = 0, end = 0;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) { words.push({ text: cur, start, end }); cur = ""; }
    } else {
      if (!cur) start = a.character_start_times_seconds[i];
      cur += ch; end = a.character_end_times_seconds[i];
    }
  });
  if (cur) words.push({ text: cur, start, end });
  return { file, duration, words };
}
