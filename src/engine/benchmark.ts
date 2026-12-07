/**
 * Pacing benchmark against a reference video you supply. Measures rhythm only (cut rate, shot length, loudness,
 * speech rate) so you can tune YOUR pacing; it never reuses the reference's content.
 */
import { existsSync } from "node:fs";
import { log, readJson, run, round, writeJson } from "../lib/util.ts";
import { measureLufs, probeDuration } from "../lib/media.ts";
import type { Project } from "../project.ts";
import type { Timing } from "../types.ts";

export interface Metrics { duration: number; shots: number; avgShot: number; cutsPer10s: number; wordsPerSec: number | null; lufs: number | null }
export interface Benchmark { at: string; reference: Metrics; ours: Metrics; advice: string[] }

export function cutTimes(file: string, threshold = 0.3): number[] {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vf", `select='gt(scene,${threshold})',showinfo`, "-an", "-f", "null", "-"], { allowFail: true });
  return [...r.stderr.matchAll(/pts_time:([\d.]+)/g)].map(m => parseFloat(m[1]));
}

export function metricsFromCuts(duration: number, cuts: number[], words: number | null, lufs: number | null): Metrics {
  const shots = cuts.length + 1;
  return { duration: round(duration, 2), shots, avgShot: round(duration / shots, 2), cutsPer10s: round((cuts.length / duration) * 10, 2), wordsPerSec: words === null ? null : round(words / duration, 2), lufs: lufs === null ? null : round(lufs, 1) };
}

export function compareMetrics(ref: Metrics, ours: Metrics): string[] {
  const a: string[] = [];
  if (ours.avgShot > ref.avgShot * 1.4) a.push(`Your average shot is ${ours.avgShot}s vs ${ref.avgShot}s in the reference. Split long scenes or add a cut/motion beat about every ${ref.avgShot.toFixed(1)}s.`);
  else if (ours.avgShot < ref.avgShot * 0.6) a.push(`You cut much faster (${ours.avgShot}s per shot) than the reference (${ref.avgShot}s). Let key moments breathe.`);
  else a.push(`Shot length is in the same range as the reference (${ours.avgShot}s vs ${ref.avgShot}s).`);
  if (ref.wordsPerSec !== null && ours.wordsPerSec !== null && Math.abs(ours.wordsPerSec - ref.wordsPerSec) > 0.8) a.push(`Speech rate differs: ${ours.wordsPerSec} words/s vs ${ref.wordsPerSec}.`);
  if (ref.lufs !== null && ours.lufs !== null && Math.abs(ours.lufs - ref.lufs) > 3) a.push(`Loudness differs by ${(ours.lufs - ref.lufs).toFixed(1)} LUFS.`);
  if (ours.duration > ref.duration * 1.5) a.push(`Your video is ${ours.duration}s vs ${ref.duration}s. Check whether the extra length earns attention.`);
  return a;
}

export const referencePath = (pr: Project) => pr.p("reference", "ref.mp4");

export function benchmarkStage(pr: Project): Benchmark {
  log.step("pacing benchmark");
  const ref = referencePath(pr);
  if (!existsSync(ref)) throw new Error("No reference video yet. Add one with: studio reference <slug> <video file>");
  const timing = readJson<Timing>(pr.p("timing.json"));
  const refM = metricsFromCuts(probeDuration(ref), cutTimes(ref), null, measureLufs(ref));
  const mp4 = pr.p("out", `${pr.slug}.mp4`);
  const ours = metricsFromCuts(timing.total, timing.scenes.slice(1).map(s => s.start), timing.words.length, existsSync(mp4) ? measureLufs(mp4) : null);
  const b: Benchmark = { at: new Date().toISOString(), reference: refM, ours, advice: compareMetrics(refM, ours) };
  writeJson(pr.p("benchmark.json"), b);
  log.ok(`reference ${refM.shots} shots / avg ${refM.avgShot}s · yours ${ours.shots} / ${ours.avgShot}s`);
  for (const t of b.advice) log.info(t);
  return b;
}
