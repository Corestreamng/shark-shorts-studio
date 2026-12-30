import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ensureDir, formatElapsed, hasBin, log, run, runAsync, readJson } from "../lib/util.ts";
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
  // On strict shared hosting (e.g. CloudLinux 100-thread LVE cap), multi-process Chrome uses ~77 threads on its own;
  // STUDIO_CHROME_SINGLE_PROCESS=1 merges all Chrome processes into one (~30-40 threads) and was proven end-to-end on s948.
  const flags = process.env.STUDIO_CHROME_SINGLE_PROCESS === "1"
    ? "--single-process --no-zygote --num-raster-threads=1"
    : "--renderer-process-limit=1 --num-raster-threads=1 --no-zygote";
  const text = `#!/bin/sh\nexec '${chrome.replaceAll("'", "'\\''")}' "$@" ${flags}\n`;
  if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text, { mode: 0o755 });
  return file;
}

/** A launcher that caps ffmpeg threads on shared hosting (default ffmpeg spawns one thread per server core). */
export function leanFfmpeg(dir: string): string | null {
  if (!hasBin("ffmpeg")) return null;
  const bin = run("sh", ["-c", "command -v ffmpeg"], { allowFail: true }).stdout.trim();
  if (!bin) return null;
  const file = join(dir, "ffmpeg-few-threads");
  if (bin === file) return file;
  const q = bin.replaceAll("'", "'\\''");
  const text = `#!/bin/sh\ncase " $* " in\n  *" -version "*|*" -encoders "*|*" -decoders "*|*" -filters "*|*" -codecs "*) exec '${q}' "$@" ;;\n  *) exec '${q}' -threads 1 -filter_threads 1 -filter_complex_threads 1 "$@" ;;\nesac\n`;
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
    if (process.platform === "linux" && !process.env.HYPERFRAMES_FFMPEG_PATH) {
      const ff = leanFfmpeg(process.env.HYPERFRAMES_CACHE_DIR);
      if (ff) process.env.HYPERFRAMES_FFMPEG_PATH = ff;
    }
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
  const onDisk = process.env.STUDIO_RENDER_ON_DISK === "1";
  const mixM4a = pr.p("audio", "mix.m4a");
  const indexHtml = pr.p("video", "index.html");
  // On shared hosting (on-disk mode), never let HyperFrames spawn ffmpeg while Chrome is open (causes EAGAIN):
  // render video-only first, let Chrome exit completely, then stream-copy mix.m4a in after.
  const separateAudio = onDisk && existsSync(mixM4a) && existsSync(indexHtml);
  const originalHtml = separateAudio ? readFileSync(indexHtml, "utf8") : "";
  const silent = pr.p("out", `${pr.slug}.silent.mp4`);
  const renderTarget = separateAudio ? silent : out;
  const renderSpan = log.span("render");
  log.info(`SharkFrames render started (quality=${quality ?? "default"}${fps ? `, fps=${fps}` : ""}${workers ? `, workers=${workers}` : ""}${separateAudio ? ", audio muxed after" : ""})…`);
  const hb = setInterval(() => log.info(`render still running (${formatElapsed(renderSpan.ms())})…`), 20_000);
  try {
    if (separateAudio) {
      const stripped = originalHtml.replace(/<audio\b[^>]*id="mix"[^>]*><\/audio>/i, "");
      if (stripped !== originalHtml) writeFileSync(indexHtml, stripped, "utf8");
    }
    const draw = () => runAsync(bin, [
      ...pre, "render", "--output", renderTarget,
      ...(quality ? ["--quality", quality] : []),
      ...(fps ? ["--fps", String(fps)] : []),
      ...(workers ? ["--workers", String(workers), onDisk ? "--low-memory-mode" : "--no-low-memory-mode"] : []),
    ], { cwd: pr.p("video"), timeout: 1_800_000, quiet: STUCK_MS });
    let r = await draw();
    if (r.stalled) {
      log.warn(`no progress for ${Math.round(STUCK_MS / 60_000)} minutes: starting the drawing again`);
      r = await draw();
    }
    if (r.status !== 0) throw new Error(`SharkFrames render failed (${r.status})\n${(r.stderr || r.stdout).slice(-1500)}`);
  } finally {
    clearInterval(hb);
    if (separateAudio) writeFileSync(indexHtml, originalHtml, "utf8");
  }
  const ffBin = (process.platform === "linux" && process.env.HYPERFRAMES_FFMPEG_PATH && existsSync(process.env.HYPERFRAMES_FFMPEG_PATH))
    ? process.env.HYPERFRAMES_FFMPEG_PATH
    : "ffmpeg";
  if (separateAudio) {
    log.info("adding narration and music (stream-copy)…");
    run(ffBin, ["-y", "-i", silent, "-i", mixM4a, "-c:v", "copy", "-c:a", "copy", "-shortest", "-movflags", "+faststart", out]);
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

  // Generate silent video if original has audio (already written directly when separateAudio is true).
  if (separateAudio) {
    result.silent = silent;
    log.ok(`silent: ${silent}`);
  } else if (hasAudioStream(out)) {
    log.info("creating silent video (stream-copy video only)…");
    run(ffBin, ["-y", "-i", out, "-c", "copy", "-an", silent]);
    result.silent = silent;
    log.ok(`silent: ${silent}`);
  }

  // Generate audio-only m4a from mix.m4a if it exists
  if (existsSync(mixM4a)) {
    const audioOut = pr.p("out", `${pr.slug}.audio.m4a`);
    log.info("creating audio-only m4a (stream-copy)…");
    run(ffBin, ["-y", "-i", mixM4a, "-c", "copy", audioOut]);
    result.audio = audioOut;
    log.ok(`audio: ${audioOut}`);
  }

  return result;
}
