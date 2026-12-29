import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { makeSilence, probeDuration } from "../lib/media.ts";
import { run } from "../lib/util.ts";
import { toolEnv } from "../lib/runtime.ts";
import { join } from "node:path";
import { kokoroFiles, piperManagedBin, piperVoiceDirs, venvBin, voicesDir } from "../lib/paths.ts";
import { kokoroLangOf } from "../resources.ts";
import type { Word } from "../types.ts";

export interface SceneVoice { file: string; duration: number; words: Word[] /* relative to scene start */ }
export interface TtsOpts { voiceId: string; wordsPerSecond: number; language: string; piperModel?: string; /** Kokoro voice id or blend, e.g. "af_heart" or "af_heart:0.7,am_michael:0.3" */ kokoroVoice?: string; /** >1 = slower (Piper length-scale; Kokoro speed = 1/x) */ lengthScale?: number; /** seconds of silence between sentences */ sentencePause?: number }

export async function synthesize(provider: string, text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  // A voice named "piper:<name>" is spoken by Piper, so one list can offer both free engines.
  const piped = (provider === "kokoro" || provider === "piper") && o.kokoroVoice?.startsWith(PIPER_VOICE);
  if (piped) return piper(text, outBase, { ...o, piperModel: piperModelFor(o.kokoroVoice!) });
  switch (provider) {
    case "silent": return silent(text, outBase, o);
    case "elevenlabs": return elevenlabs(text, outBase, o);
    case "espeak": return espeak(text, outBase, o);
    case "piper": return piper(text, outBase, o);
    case "kokoro": return kokoro(text, outBase, o);
    default: throw new Error(`Unknown tts provider "${provider}" (silent | espeak | piper | kokoro | elevenlabs)`);
  }
}

const PIPER_VOICE = "piper:";

function piperModelFor(voice: string): string {
  const name = voice.slice(PIPER_VOICE.length);
  const f = /^[\w.+-]+$/.test(name) ? piperVoiceDirs().map(d => join(d, `${name}.onnx`)).find(existsSync) : undefined;
  if (!f) throw new Error("That voice is no longer available. Choose another one.");
  return f;
}

/** Every voice a video can be given while Kokoro is the engine: its own, then the installed Piper voices. */
export function allVoices(): string[] {
  const piped = piperVoiceDirs().flatMap(d => readdirSync(d).filter(f => f.endsWith(".onnx")).map(f => PIPER_VOICE + f.replace(/\.onnx$/, "")));
  return [...kokoroVoices(), ...[...new Set(piped)].sort()];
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
  const managed = piperManagedBin();
  if (managed) return managed;
  for (const c of [venvBin("piper"), join(process.env.HOME ?? "", ".local/share/piper/venv/bin/piper")]) if (existsSync(c)) return c;
  return "piper";
}

/** Split narration into sentences (keeps abbreviations like "U.S." or "3.5" inside their sentence). */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  const toks = text.trim().split(/\s+/).filter(Boolean);
  toks.forEach((t, i) => {
    cur.push(t);
    const next = toks[i + 1];
    const ends = /[.!?]["'”’)]*$/.test(t) && !/^([A-Z]\.){1,3}$|^(e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|St|approx)\.$/i.test(t);
    if (ends && (!next || /^["'“‘(]?[A-Z0-9]/.test(next))) { out.push(cur.join(" ")); cur = []; }
  });
  if (cur.length) out.push(cur.join(" "));
  return out;
}

async function piper(text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  const model = o.piperModel ?? process.env.PIPER_MODEL;
  if (!model) throw new Error("Set voice.piperModel in config/studio.local.json (path to a Piper .onnx voice).");
  const file = outBase + ".wav";
  const flags = ["--model", model, ...(o.lengthScale ? ["--length-scale", String(o.lengthScale)] : [])];
  const pause = o.sentencePause ?? 0;
  const parts = pause > 0 ? sentences(text) : [text];
  if (parts.length < 2) {
    const r = spawnSync(piperBin(), [...flags, "--output_file", file], { input: text, encoding: "utf8", env: toolEnv() });
    if (r.status !== 0) throw new Error(`piper failed: ${r.stderr?.slice(-500)}`);
    const duration = probeDuration(file);
    return { file, duration, words: estimateWords(text, duration) };
  }
  // Paced delivery: each sentence on its own, joined with an exact pause, so every word time stays exact.
  return joinSentences(parts, outBase, pause, (sent, f) => {
    const r = spawnSync(piperBin(), [...flags, "--output_file", f], { input: sent, encoding: "utf8", env: toolEnv() });
    if (r.status !== 0) throw new Error(`piper failed: ${r.stderr?.slice(-500)}`);
  });
}

/** Synthesize each sentence to its own clip, then join them with exact pauses; word times are shifted per clip. */
function joinSentences(parts: string[], outBase: string, pause: number, synthOne: ((s: string, f: string) => void) | null, made?: { f: string; d: number }[]): SceneVoice {
  const file = outBase + ".wav";
  const words: Word[] = [];
  const clips: { f: string; d: number }[] = [];
  let t = 0;
  for (const [i, s] of parts.entries()) {
    const f = made?.[i].f ?? `${outBase}.s${i}.wav`;
    if (!made) synthOne!(s, f);
    let d = made?.[i].d ?? probeDuration(f);
    if (!Number.isFinite(d) || d <= 0.01) { d = 0.1; makeSilence(f, d); }
    for (const w of estimateWords(s, d)) words.push({ text: w.text, start: t + w.start, end: t + w.end });
    clips.push({ f, d });
    t += d + (i < parts.length - 1 ? pause : 0);
  }
  const pads = clips.map((c, i) => `[${i}:a]aresample=44100,aformat=channel_layouts=mono,apad=whole_dur=${(c.d + (i < clips.length - 1 ? pause : 0)).toFixed(3)}[a${i}]`);
  run("ffmpeg", ["-v", "error", "-y", ...clips.flatMap(c => ["-i", c.f]), "-filter_complex", `${pads.join(";")};${clips.map((_, i) => `[a${i}]`).join("")}concat=n=${clips.length}:v=0:a=1[out]`, "-map", "[out]", file]);
  for (const c of clips) rmSync(c.f, { force: true });
  return { file, duration: probeDuration(file), words };
}

/** Kokoro-82M (Apache-2.0): natural, runs at about real time on a laptop CPU. Installed by `npm run setup`. */
async function kokoro(text: string, outBase: string, o: TtsOpts): Promise<SceneVoice> {
  const k = kokoroFiles();
  if (!k) throw new Error("Kokoro is not installed: run `npm run setup` (or pick another voice engine in Settings).");
  const parts = (o.sentencePause ?? 0) > 0 ? sentences(text) : [text];
  const items = parts.map((t, i) => ({ text: t, out: parts.length > 1 ? `${outBase}.s${i}.wav` : `${outBase}.raw.wav` }));
  const fallbackLang = o.language?.startsWith("en") ? (o.language.includes("gb") ? "en-gb" : "en-us") : (o.language || "en-us");
  const lang = kokoroLangOf(o.kokoroVoice || "af_heart", fallbackLang);
  const req = { model: k.model, voices: k.voices, voice: o.kokoroVoice || "af_heart", speed: 1 / (o.lengthScale || 1), lang, items };
  const r = spawnSync(k.python, ["-I", k.script], { input: JSON.stringify(req), encoding: "utf8", maxBuffer: 1 << 24, env: toolEnv() });
  if (r.status !== 0) throw new Error(`kokoro failed: ${(r.stderr || r.stdout).slice(-600)}`);
  const res = JSON.parse(r.stdout.trim().split("\n").pop()!) as { items: { out: string; duration: number }[] };
  if (parts.length > 1) return joinSentences(parts, outBase, o.sentencePause ?? 0, null, res.items.map(x => ({ f: x.out, d: x.duration })));
  const file = outBase + ".wav";
  run("ffmpeg", ["-v", "error", "-y", "-i", items[0].out, "-ar", "44100", "-ac", "1", file]);
  rmSync(items[0].out, { force: true });
  const duration = probeDuration(file);
  return { file, duration, words: estimateWords(text, duration) };
}

/** Kokoro's built-in voices (needs the model installed). */
export function kokoroVoices(): string[] {
  const k = kokoroFiles();
  if (!k) return [];
  const cache = join(voicesDir(), "kokoro", "voices.json");
  if (existsSync(cache)) try { return JSON.parse(readFileSync(cache, "utf8")); } catch { /* rebuild */ }
  const r = spawnSync(k.python, ["-I", k.script], { env: toolEnv(), input: JSON.stringify({ model: k.model, voices: k.voices, list: true, items: [] }), encoding: "utf8" });
  try {
    const v = JSON.parse(r.stdout.trim().split("\n").pop()!).voices as string[];
    if (v.length) {
      try { writeFileSync(cache, JSON.stringify(v)); } catch { /* read-only data dir (e.g. Docker www-data) */ }
    }
    return v;
  } catch { return []; }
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
