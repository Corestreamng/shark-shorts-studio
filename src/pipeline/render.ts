import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ensureDir, log, run } from "../lib/util.ts";
import type { Project } from "../project.ts";

export function renderStage(pr: Project) {
  log.step("render");
  const bin = join(ROOT, "node_modules", ".bin", "hyperframes");
  if (!existsSync(bin)) throw new Error("hyperframes not installed: run `npm install` in shorts-studio.");
  // HyperFrames refuses a group-writable ~/.cache, so use a private cache and the system Chrome.
  process.env.HYPERFRAMES_CACHE_DIR ??= join(process.env.HOME ?? ROOT, ".local", "share", "hyperframes");
  ensureDir(process.env.HYPERFRAMES_CACHE_DIR);
  for (const c of ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"])
    if (!process.env.HYPERFRAMES_BROWSER_PATH && existsSync(c)) process.env.HYPERFRAMES_BROWSER_PATH = c;
  const vdir = pr.p("video");
  ensureDir(pr.p("out"));
  const out = pr.p("out", `${pr.slug}.mp4`);
  const lint = run(bin, ["lint"], { cwd: vdir, allowFail: true });
  const lintOut = (lint.stdout + lint.stderr).trim();
  if (lint.status !== 0) log.warn(`hyperframes lint reported issues:\n${lintOut.split("\n").map(l => "      " + l).join("\n")}`);
  run(bin, ["render", "--output", out], { cwd: vdir });
  log.ok(out);
}
