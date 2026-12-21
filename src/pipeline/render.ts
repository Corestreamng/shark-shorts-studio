import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ensureDir, log, run } from "../lib/util.ts";
import { chromePath, dataDir, hyperframesCmd } from "../lib/paths.ts";
import { browserStatus } from "../resources.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
import { filmHtmlPath, renderFilm, usesFilmMode } from "./film.ts";
import type { Project } from "../project.ts";

/** HyperFrames refuses a group-writable ~/.cache, so point it at a private dir and the detected Chrome. */
export function ensureHyperframesEnv() {
  process.env.HYPERFRAMES_CACHE_DIR ??= join(dataDir(), "hyperframes");
  ensureDir(process.env.HYPERFRAMES_CACHE_DIR);
  const chrome = chromePath() ?? browserStatus().path ?? null;
  if (chrome && !process.env.HYPERFRAMES_BROWSER_PATH && existsSync(chrome)) process.env.HYPERFRAMES_BROWSER_PATH = chrome;
}

export async function renderStage(pr: Project, force = false, opts: { quality?: "draft" | "looks" | "delivery"; fps?: number } = {}) {
  if (!force && isFresh(pr, "render")) return log.ok("video up to date");
  log.step("render");
  const inputsAtStart = nodeInputs(pr, "render");
  if (usesFilmMode(pr) && existsSync(filmHtmlPath(pr))) {
    await renderFilm(pr, opts);
    record(pr, "render", inputsAtStart);
    return;
  }
  const hf = hyperframesCmd();
  if (!hf) throw new Error("hyperframes not installed: run `npm install` in shark-shorts-studio.");
  const [bin, pre] = hf;
  ensureHyperframesEnv();
  const vdir = pr.p("video");
  ensureDir(pr.p("out"));
  const out = pr.p("out", `${pr.slug}.mp4`);
  const lint = run(bin, [...pre, "lint"], { cwd: vdir, allowFail: true });
  const lintOut = (lint.stdout + lint.stderr).trim();
  if (lint.status !== 0) log.warn(`hyperframes lint reported issues:\n${lintOut.split("\n").map(l => "      " + l).join("\n")}`);
  const fps = opts.fps ?? (Number(process.env.STUDIO_RENDER_FPS) || undefined);
  const quality = opts.quality ?? (process.env.STUDIO_RENDER_QUALITY as "draft" | "looks" | "delivery" | undefined);
  const workers = Number(process.env.STUDIO_RENDER_WORKERS) || undefined;
  run(bin, [
    ...pre, "render", "--output", out,
    ...(quality ? ["--quality", quality] : []),
    ...(fps ? ["--fps", String(fps)] : []),
    ...(workers ? ["--workers", String(workers), "--no-low-memory-mode"] : []),
  ], { cwd: vdir });
  record(pr, "render", inputsAtStart);
  log.ok(out);
}
