import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ensureDir, log, run } from "../lib/util.ts";
import { chromePath, dataDir, hyperframesCmd } from "../lib/paths.ts";
import { browserStatus } from "../resources.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
import type { Project } from "../project.ts";

export function renderStage(pr: Project, force = false, opts: { quality?: "draft" | "looks" | "delivery"; fps?: number } = {}) {
  if (!force && isFresh(pr, "render")) return log.ok("video up to date");
  log.step("render");
  const inputsAtStart = nodeInputs(pr, "render");
  const hf = hyperframesCmd();
  if (!hf) throw new Error("hyperframes not installed: run `npm install` in shark-shorts-studio.");
  const [bin, pre] = hf;
  // HyperFrames refuses a group-writable ~/.cache, so use a private cache and the system Chrome.
  process.env.HYPERFRAMES_CACHE_DIR ??= join(dataDir(), "hyperframes");
  ensureDir(process.env.HYPERFRAMES_CACHE_DIR);
  // A system Chrome if there is one, else the downloaded copy in Resources, else HyperFrames fetches on first render.
  const chrome = chromePath() ?? browserStatus().path ?? null;
  if (chrome && !process.env.HYPERFRAMES_BROWSER_PATH && existsSync(chrome)) process.env.HYPERFRAMES_BROWSER_PATH = chrome;
  const vdir = pr.p("video");
  ensureDir(pr.p("out"));
  const out = pr.p("out", `${pr.slug}.mp4`);
  const lint = run(bin, [...pre, "lint"], { cwd: vdir, allowFail: true });
  const lintOut = (lint.stdout + lint.stderr).trim();
  if (lint.status !== 0) log.warn(`hyperframes lint reported issues:\n${lintOut.split("\n").map(l => "      " + l).join("\n")}`);
  run(bin, [...pre, "render", "--output", out, ...(opts.quality ? ["--quality", opts.quality] : []), ...(opts.fps ? ["--fps", String(opts.fps)] : [])], { cwd: vdir });
  record(pr, "render", inputsAtStart);
  log.ok(out);
}
