import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ensureDir, log, readJson, run, writeJson, round, ROOT } from "../lib/util.ts";
import { synthesize } from "../providers/tts.ts";
import type { Project } from "../project.ts";
import type { Script, Timing, Word } from "../types.ts";

const TAIL = 0.28;   // breathing room after each scene's speech
const MIN_SCENE = 1.8;

export async function voiceStage(pr: Project, force = false) {
  log.step("voice + timing");
  if (existsSync(pr.p("timing.json")) && existsSync(pr.p("audio", "mix.m4a")) && !force) return log.ok("timing.json + mix.m4a exist");
  const script = readJson<Script>(pr.p("script.json"));
  const dir = ensureDir(pr.p("audio"));
  const { tts } = pr.config.providers;
  const timing: Timing = { scenes: [], words: [], total: 0 };
  let t = 0;
  const durations: { file: string; dur: number }[] = [];
  for (const sc of script.scenes) {
    const v = await synthesize(tts, sc.narration, `${dir}/${sc.id}`, { ...pr.config.voice });
    const dur = round(Math.max(MIN_SCENE, v.duration + TAIL));
    timing.scenes.push({ id: sc.id, start: round(t), duration: dur, audio: v.file });
    for (const w of v.words) timing.words.push({ text: w.text, start: round(t + w.start), end: round(t + w.end) } as Word);
    durations.push({ file: v.file, dur });
    t += dur;
    log.info(`${sc.id}: ${dur.toFixed(2)}s`);
  }
  timing.total = round(t);
  writeJson(pr.p("timing.json"), timing);
  mixAudio(pr, durations, timing.total);
  log.ok(`total ${timing.total}s via "${tts}"`);
  if (tts === "silent") log.warn("tts=silent: the render has NO voice. Set providers.tts in config/studio.local.json.");
}

/** voice (padded per scene, concatenated) + optional ducked music -> loudness-normalised AAC. */
function mixAudio(pr: Project, parts: { file: string; dur: number }[], total: number) {
  const args = ["-y"];
  parts.forEach(p => args.push("-i", p.file));
  const music = pickMusic(pr);
  if (music) args.push("-stream_loop", "-1", "-i", music);
  const pads = parts.map((p, i) => `[${i}:a]aresample=44100,aformat=channel_layouts=mono,apad=whole_dur=${p.dur.toFixed(3)}[v${i}]`);
  const concat = `${parts.map((_, i) => `[v${i}]`).join("")}concat=n=${parts.length}:v=0:a=1[voice]`;
  const lufs = pr.config.audio.targetLufs;
  let fc: string;
  if (music) {
    const mi = parts.length;
    fc = [...pads, concat,
      `[voice]asplit=2[vo][sc]`,
      `[${mi}:a]aresample=44100,aformat=channel_layouts=mono,volume=${pr.config.audio.musicVolume}[m]`,
      `[m][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[md]`,
      `[vo][md]amix=inputs=2:duration=first:normalize=0,loudnorm=I=${lufs}:TP=-1.5:LRA=11[out]`].join(";");
  } else {
    fc = [...pads, concat, `[voice]loudnorm=I=${lufs}:TP=-1.5:LRA=11[out]`].join(";");
  }
  args.push("-filter_complex", fc, "-map", "[out]", "-t", total.toFixed(3), "-ac", "2", "-c:a", "aac", "-b:a", "192k", pr.p("audio", "mix.m4a"));
  run("ffmpeg", args);
}

function pickMusic(pr: Project): string | null {
  for (const d of [pr.p("assets"), join(ROOT, "assets", "music", pr.format.id), join(ROOT, "assets", "music")]) {
    if (!existsSync(d)) continue;
    const f = readdirSync(d).find(n => /\.(mp3|wav|m4a|ogg)$/i.test(n));
    if (f) return join(d, f);
  }
  return null;
}
