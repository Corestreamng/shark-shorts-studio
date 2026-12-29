import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ensureDir, formatElapsed, log, run, runAsync, readJson } from "../lib/util.ts";
import { chromePath, dataDir, hyperframesCmd } from "../lib/paths.ts";
import { hasAudioStream } from "../lib/media.ts";
import { browserStatus } from "../resources.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
import { filmHtmlPath, renderFilm, usesFilmMode, srtFromFilmData, buildFilmData, type SrtOutput } from "./film.ts";
import { applyWatermark, checkLength } from "./watermark.ts";
import type { Project } from "../project.ts";
import type { Timing } from "../types.ts";

/** Output paths for the render stage. */
export interface RenderOutputs {
  video: string;
  silent?: string;
  audio?: string;
  srt?: SrtOutput;
}

/** Drawing reports progress every few seconds, also on slow machines. Chrome now and then stops answering for good. */
const STUCK_MS = Number(process.env.STUDIO_RENDER_STUCK_MS) || (process.env.STUDIO_RENDER_ON_DISK === "1" ? 420_000 : 180_000);

/**
 * A launcher that starts Chrome with fewer threads. HyperFrames has no setting for extra Chrome options.
 * Not --in-process-gpu: it saves more, but in 1 of 3 renders Chrome stopped answering.
 */
export function leanChrome(chrome: string, dir: string): string {
  const file = join(dir, "chrome-few-threads");
  if (chrome === file) return file;
  const flags = [
    "--renderer-process-limit=1",
    "--num-raster-threads=1",
    "--no-zygote",
    "--disable-dev-shm-usage",
    "--disable-background-networking",
    "--disable-extensions",
    "--disable-sync",
    "--disable-translate",
    "--disable-crash-reporter",
    "--no-first-run",
    "--mute-audio",
    "--disable-features=AudioServiceOutOfProcess,Translate,BackForwardCache",
  ].join(" ");
  const text = `#!/bin/sh\nexec '${chrome.replaceAll("'", "'\\''")}' "$@" ${flags}\n`;
  if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text, { mode: 0o755 });
  return file;
}

/** HyperFrames refuses a group-writable ~/.cache, so point it at a private dir and the detected Chrome. */
export function ensureHyperframesEnv() {
  process.env.HYPERFRAMES_CACHE_DIR ??= join(dataDir(), "hyperframes");
  ensureDir(process.env.HYPERFRAMES_CACHE_DIR);
  const chrome = chromePath() ?? browserStatus().path ?? null;
  if (chrome && !process.env.HYPERFRAMES_BROWSER_PATH && existsSync(chrome)) process.env.HYPERFRAMES_BROWSER_PATH = chrome;
  if (process.env.STUDIO_RENDER_ON_DISK === "1") {
    // Draw every frame first, encode after: Chrome and ffmpeg side by side pass the thread limit of shared hosting.
    process.env.PRODUCER_ENABLE_STREAMING_ENCODE ??= "false";
    if (process.platform === "linux" && process.env.HYPERFRAMES_BROWSER_PATH) process.env.HYPERFRAMES_BROWSER_PATH = leanChrome(process.env.HYPERFRAMES_BROWSER_PATH, process.env.HYPERFRAMES_CACHE_DIR);
  }
}

export async function renderStage(pr: Project, force = false, opts: { quality?: "draft" | "looks" | "delivery"; fps?: number } = {}): Promise<RenderOutputs> {
  if (!force && isFresh(pr, "render")) {
    const out = pr.p("out", `${pr.slug}.mp4`);
    const silent = pr.p("out", `${pr.slug}.silent.mp4`);
    const audio = pr.p("out", `${pr.slug}.audio.m4a`);
    const srt = pr.p("out", `${pr.slug}.srt`);
    log.ok("video up to date");
    return {
      video: out,
      ...(existsSync(silent) ? { silent } : {}),
      ...(existsSync(audio) ? { audio } : {}),
      ...(existsSync(srt) ? { srt: { path: srt, mime: "application/x-subrip" } } : {}),
    };
  }
  log.step("render");
  checkLength(pr);
  const inputsAtStart = nodeInputs(pr, "render");
  if (usesFilmMode(pr) && existsSync(filmHtmlPath(pr))) {
    const result = await renderFilm(pr, opts);
    record(pr, "render", inputsAtStart);
    return result;
  }
  const hf = hyperframesCmd();
  if (!hf) throw new Error("hyperframes not installed: run `npm install` in shark-shorts-studio.");
  const [bin, pre] = hf;
  ensureHyperframesEnv();
  ensureDir(pr.p("out"));
  const out = pr.p("out", `${pr.slug}.mp4`);
  const lint = run(bin, [...pre, "lint"], { cwd: pr.p("video"), allowFail: true });
  const lintOut = (lint.stdout + lint.stderr).trim();
  if (lint.status !== 0) log.warn(`SharkFrames lint reported issues:\n${lintOut.split("\n").map(l => "      " + l).join("\n")}`);
  const fps = opts.fps ?? (Number(process.env.STUDIO_RENDER_FPS) || undefined);
  const bq = existsSync(pr.p("brief.json")) ? readJson<{ renderQuality?: "draft" | "looks" | "delivery" }>(pr.p("brief.json")).renderQuality : undefined;
  const quality = opts.quality ?? bq ?? (process.env.STUDIO_RENDER_QUALITY as "draft" | "looks" | "delivery" | undefined);
  const workers = Number(process.env.STUDIO_RENDER_WORKERS) || undefined;
  const renderSpan = log.span("render");
  log.info(`SharkFrames render started (quality=${quality ?? "default"}${fps ? `, fps=${fps}` : ""}${workers ? `, workers=${workers}` : ""})…`);
  const hb = setInterval(() => log.info(`render still running (${formatElapsed(renderSpan.ms())})…`), 20_000);
  try {
    const draw = () => runAsync(bin, [
      ...pre, "render", "--output", out,
      ...(quality ? ["--quality", quality] : []),
      ...(fps ? ["--fps", String(fps)] : []),
      ...(workers ? ["--workers", String(workers), process.env.STUDIO_RENDER_ON_DISK === "1" ? "--low-memory-mode" : "--no-low-memory-mode"] : []),
    ], { cwd: pr.p("video"), timeout: 1_800_000, quiet: STUCK_MS });
    let r = await draw();
    if (r.stalled) {
      log.warn(`no progress for ${Math.round(STUCK_MS / 60_000)} minutes: starting the drawing again`);
      r = await draw();
    }
    if (r.status !== 0) throw new Error(`SharkFrames render failed (${r.status})\n${(r.stderr || r.stdout).slice(-1500)}`);
  } finally {
    clearInterval(hb);
  }
  applyWatermark(out);
  renderSpan.end(out);
  record(pr, "render", inputsAtStart);
  log.ok(out);

  const result: RenderOutputs = { video: out };
  const timing = existsSync(pr.p("timing.json")) ? readJson<Timing>(pr.p("timing.json")) : null;
  if (timing?.words?.length || timing?.scenes?.length) {
    const script = readJson(pr.p("script.json"));
    const data = buildFilmData(pr, script, timing);
    const srt = srtFromFilmData(pr, data);
    result.srt = srt;
    log.ok(`SRT: ${srt.path}`);
  }

  // Generate silent video if original has audio
  if (hasAudioStream(out)) {
    const silent = pr.p("out", `${pr.slug}.silent.mp4`);
    log.info("creating silent video (stream-copy video only)…");
    run("ffmpeg", ["-y", "-i", out, "-c", "copy", "-an", silent]);
    result.silent = silent;
    log.ok(`silent: ${silent}`);
  }

  // Generate audio-only m4a from mix.m4a if it exists
  const mixM4a = pr.p("audio", "mix.m4a");
  if (existsSync(mixM4a)) {
    const audioOut = pr.p("out", `${pr.slug}.audio.m4a`);
    log.info("creating audio-only m4a (stream-copy)…");
    run("ffmpeg", ["-y", "-i", mixM4a, "-c", "copy", audioOut]);
    result.audio = audioOut;
    log.ok(`audio: ${audioOut}`);
  }

  return result;
}
