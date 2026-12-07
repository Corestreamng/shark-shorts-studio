import { existsSync, statSync } from "node:fs";
import { hasAudioStream, measureLufs, probeDuration, probeVideo } from "../lib/media.ts";
import { log, readJson, writeJson } from "../lib/util.ts";
import type { Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

export interface Check { name: string; level: "pass" | "warn" | "fail"; detail: string }

/** Script-level checks: retention + originality hygiene. Pure function, unit-tested. */
export function scriptChecks(script: Script, timing: Timing | null, maxHook: number, range: [number, number]): Check[] {
  const c: Check[] = [];
  const add = (name: string, ok: boolean, detail: string, level: "warn" | "fail" = "warn") =>
    c.push({ name, level: ok ? "pass" : level, detail });
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

  const hookWords = words(script.hook);
  add("hook-length", hookWords <= 10, `hook is ${hookWords} words (<= 10 so it lands in ~3s)`);
  add("hook-first", script.scenes[0].narration.toLowerCase().startsWith(script.hook.toLowerCase().replace(/[.!?]$/, "").slice(0, 12)), "scene 1 should open with the hook");
  add("no-generic-opener", !/^(hey guys|hi guys|hello everyone|in this video|welcome back|today we)/i.test(script.hook), "avoid filler openers");
  const long = script.scenes.filter(s => words(s.narration) > 26);
  add("scene-pacing", long.length === 0, long.length ? `scenes too wordy: ${long.map(s => s.id).join(", ")}` : "every scene <= 26 words");
  add("scene-count", script.scenes.length >= 4, `${script.scenes.length} scenes (>= 4 keeps visual change frequent)`);
  const motions = new Set(script.scenes.map(s => s.visual.motion ?? "auto"));
  add("motion-variety", motions.size >= 2 || script.scenes.length < 3, "vary camera motion across scenes");
  add("cta-not-begging", !/(like and subscribe|smash that|don't forget to)/i.test(script.cta), "CTA should be a question or loop, not a plea");
  add("mock-script", !script.title.startsWith("[mock]"), "script is a [mock] placeholder — not publishable", "fail");
  if (script.realisticAI) add("ai-disclosure-flagged", true, "realistic AI content → set the 'altered or synthetic' toggle on upload");
  if (timing) {
    add("duration-range", timing.total >= range[0] && timing.total <= range[1], `${timing.total.toFixed(1)}s (target ${range[0]}-${range[1]}s)`);
    add("hook-timing", timing.scenes[0].duration <= maxHook + 3, `scene 1 lasts ${timing.scenes[0].duration.toFixed(1)}s`);
    const longest = Math.max(...timing.scenes.map(s => s.duration));
    add("visual-change-rate", longest <= 8, `longest single visual ${longest.toFixed(1)}s (<= 8s)`);
  }
  return c;
}

export function qaStage(pr: Project): boolean {
  log.step("qa");
  const script = readJson<Script>(pr.p("script.json"));
  const timing = readJson<Timing>(pr.p("timing.json"));
  const checks = scriptChecks(script, timing, pr.format.maxHookSeconds, pr.format.targetSeconds);
  const mp4 = pr.p("out", `${pr.slug}.mp4`);
  const add = (name: string, ok: boolean, detail: string, level: "warn" | "fail" = "fail") => checks.push({ name, level: ok ? "pass" : level, detail });

  if (!existsSync(mp4)) add("file-exists", false, `missing ${mp4}`);
  else {
    const v = probeVideo(mp4), dur = probeDuration(mp4), mb = statSync(mp4).size / 1e6;
    add("resolution", v.width === pr.config.video.width && v.height === pr.config.video.height, `${v.width}x${v.height} (want ${pr.config.video.width}x${pr.config.video.height})`);
    add("duration-matches", Math.abs(dur - timing.total) < 0.6, `video ${dur.toFixed(2)}s vs plan ${timing.total}s`);
    add("under-60s", dur < 60, `${dur.toFixed(1)}s (Shorts-safe < 60s)`, "warn");
    add("has-audio", hasAudioStream(mp4), "audio stream present");
    const lufs = measureLufs(mp4);
    add("loudness", lufs !== null && Math.abs(lufs - pr.config.audio.targetLufs) <= 2.5,
      lufs === null ? "no measurable audio (silent TTS?)" : `${lufs.toFixed(1)} LUFS (target ${pr.config.audio.targetLufs} ±2.5)`);
    add("file-size", mb < 250, `${mb.toFixed(1)} MB`, "warn");
  }
  writeJson(pr.p("qa.json"), { at: new Date().toISOString(), checks });
  for (const k of checks) (k.level === "pass" ? log.ok : log.warn)(`${k.level.toUpperCase().padEnd(4)} ${k.name}: ${k.detail}`);
  const fails = checks.filter(k => k.level === "fail").length;
  fails ? log.warn(`${fails} blocking issue(s) — not ready to publish`) : log.ok("ready to publish (review warnings)");
  return fails === 0;
}
