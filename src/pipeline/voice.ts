import { existsSync, writeFileSync } from "node:fs";
import { ensureDir, log, readJson, run, writeJson, round } from "../lib/util.ts";
import { synthesize } from "../providers/tts.ts";
import { paceOf } from "./pace.ts";
import { isFresh, musicFile, nodeInputs, record } from "../engine/graph.ts";
import type { Project } from "../project.ts";
import type { Script, Timing, Word } from "../types.ts";

const MIN_SCENE = 1.8;

interface SceneAudio { file: string; duration: number; words: Word[] }

/** One scene = one cached voice clip. Only scenes whose narration/voice settings changed are re-synthesised. */
export async function voiceStage(pr: Project, force = false) {
  log.step("voice");
  const script = readJson<Script>(pr.p("script.json"));
  const dir = ensureDir(pr.p("audio"));
  let made = 0, reused = 0;
  for (const sc of script.scenes) {
    const id = `voice:${sc.id}`;
    if (!force && isFresh(pr, id)) { reused++; continue; }
    const inputs = nodeInputs(pr, id);
    const defaultKokoro = pr.config.voice.kokoroVoice ?? pr.style?.defaults?.kokoroVoice;
    const v = sc.lines?.length
      ? await voiceLines(pr, script, sc.lines, `${dir}/${sc.id}`)
      : await synthesize(pr.config.providers.tts, sc.narration, `${dir}/${sc.id}`, { ...pr.config.voice, ...(defaultKokoro ? { kokoroVoice: defaultKokoro } : {}), ...delivery(pr) });
    writeJson(pr.p("audio", `${sc.id}.json`), { file: v.file, duration: v.duration, words: v.words } satisfies SceneAudio);
    record(pr, id, inputs);
    made++; log.info(`${sc.id}: voiced (${v.duration.toFixed(1)}s)`);
  }
  log.ok(`${made} scene voice(s) generated, ${reused} reused from cache via "${pr.config.providers.tts}"`);
  if (pr.config.providers.tts === "silent") log.warn("tts=silent: the render has NO voice. Pick a voice engine in Settings.");
  mixStage(pr, force);
}

const LINE_GAP = 0.22; // a breath between speakers

/** The TTS options for one speaker: their character voice override, else their cast role's voice, else the main voice. */
export function voiceFor(pr: Project, script: Script, speaker: string) {
  const member = speaker === "narrator" ? undefined : script.cast?.find(c => c.id === speaker);
  const role = member?.voice ?? "narrator";
  const r = pr.config.voice.roles?.[role] ?? {};
  const defaultKokoro = pr.config.voice.kokoroVoice ?? pr.style?.defaults?.kokoroVoice;
  return {
    ...pr.config.voice, ...delivery(pr),
    piperModel: member?.piperModel ?? r.piperModel ?? pr.config.voice.piperModel,
    kokoroVoice: member?.kokoroVoice ?? r.kokoroVoice ?? defaultKokoro,
    voiceId: member?.elevenlabsVoiceId ?? r.elevenlabsVoiceId ?? pr.config.voice.elevenlabsVoiceId,
  };
}

/** The art style's delivery (pace) for the TTS engine. */
export const delivery = (pr: Project) => { const p = paceOf(pr.config, pr.style?.delivery); return { lengthScale: p.lengthScale, sentencePause: p.sentencePause }; };
export const sceneTail = (pr: Project) => paceOf(pr.config, pr.style?.delivery).sceneTail;

/** Dialogue scene: each line in its speaker's voice, joined with short gaps into one scene clip with shifted word times. */
async function voiceLines(pr: Project, script: Script, lines: { speaker: string; text: string }[], outBase: string): Promise<SceneAudio> {
  const parts: { file: string; duration: number }[] = [];
  const words: Word[] = [];
  let t = 0;
  for (const [i, l] of lines.entries()) {
    const v = await synthesize(pr.config.providers.tts, l.text, `${outBase}.l${i}`, voiceFor(pr, script, l.speaker));
    for (const w of v.words) words.push({ text: w.text, start: round(t + w.start), end: round(t + w.end) });
    parts.push({ file: v.file, duration: v.duration });
    t += v.duration + (i < lines.length - 1 ? LINE_GAP : 0);
  }
  const file = `${outBase}.wav`;
  const pads = parts.map((p, i) => `[${i}:a]aresample=44100,aformat=channel_layouts=mono${i < parts.length - 1 ? `,apad=pad_dur=${LINE_GAP}` : ""}[a${i}]`);
  run("ffmpeg", ["-y", ...parts.flatMap(p => ["-i", p.file]), "-filter_complex", `${pads.join(";")};${parts.map((_, i) => `[a${i}]`).join("")}concat=n=${parts.length}:v=0:a=1[out]`, "-map", "[out]", file]);
  return { file, duration: round(t), words };
}

/** Stitch scene clips into timing.json + the final loudness-normalised mix. Skipped when no clip changed. */
export function mixStage(pr: Project, force = false) {
  if (!force && isFresh(pr, "mix")) return log.ok("audio mix up to date");
  log.step("audio mix");
  const script = readJson<Script>(pr.p("script.json"));
  const inputs = nodeInputs(pr, "mix");
  const timing: Timing = { scenes: [], words: [], total: 0 };
  const parts: { file: string; dur: number }[] = [];
  let t = 0;
  for (const sc of script.scenes) {
    const a = readJson<SceneAudio>(pr.p("audio", `${sc.id}.json`));
    const dur = round(Math.max(MIN_SCENE, a.duration + sceneTail(pr)));
    timing.scenes.push({ id: sc.id, start: round(t), duration: dur, audio: a.file });
    for (const w of a.words) timing.words.push({ text: w.text, start: round(t + w.start), end: round(t + w.end) });
    parts.push({ file: a.file, dur });
    t += dur;
  }
  timing.total = round(t);
  writeJson(pr.p("timing.json"), timing);
  mixAudio(pr, parts, timing.total);
  record(pr, "mix", inputs);
  log.ok(`${timing.total}s total`);
}

/** voice (padded per scene, concatenated) + optional ducked music -> loudness-normalised AAC. */
function mixAudio(pr: Project, parts: { file: string; dur: number }[], total: number) {
  const args = ["-y"];
  parts.forEach(p => args.push("-i", p.file));
  const music = musicFile(pr);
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
export { existsSync, writeFileSync };
