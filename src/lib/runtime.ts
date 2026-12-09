/**
 * Bundled tools (installed app and Docker): node, python, ffmpeg and ffprobe that ship inside the app's own
 * `runtime/` folder. They are always called by absolute path and given a clean environment, so they never
 * collide with whatever the machine has installed: nothing is added to the system PATH, and the user's
 * PYTHONPATH / NODE_OPTIONS / etc. are ignored. From a git checkout there is no runtime/ and system tools are used.
 *
 * Layout: runtime/bin/{ffmpeg,ffprobe}[.exe] · runtime/python/{bin/python3 | python.exe} · runtime/node/…
 * This file imports nothing from the rest of the app so any module can use it.
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WIN = process.platform === "win32";
const CODE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const runtimeDir = () => process.env.SHARK_SHORTS_STUDIO_RUNTIME ?? join(CODE_ROOT, "runtime");

export type BundledTool = "ffmpeg" | "ffprobe" | "python";

/** Absolute path of a bundled tool, or null when this install doesn't ship one. */
export function bundled(tool: BundledTool): string | null {
  const r = runtimeDir();
  const candidates = tool === "python"
    ? (WIN ? [join(r, "python", "python.exe")] : [join(r, "python", "bin", "python3"), join(r, "python", "bin", "python")])
    : [join(r, "bin", WIN ? `${tool}.exe` : tool)];
  return candidates.find(existsSync) ?? null;
}

/** True for the installed app / Docker image, false for a source checkout. */
export const isBundled = () => bundled("ffmpeg") !== null || bundled("python") !== null;

/**
 * The environment for a tool we spawn. Always drops variables that could redirect a bundled Python or Node
 * to the user's own packages. With a bundled runtime, our bin folder goes first on this child's PATH only.
 */
export function toolEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const k of ["PYTHONPATH", "PYTHONHOME", "PYTHONSTARTUP", "PYTHONUSERBASE", "NODE_OPTIONS", "NODE_PATH", "LD_PRELOAD", "DYLD_INSERT_LIBRARIES"]) delete env[k];
  env.PYTHONNOUSERSITE = "1";
  env.PYTHONDONTWRITEBYTECODE = "1";
  const bin = join(runtimeDir(), "bin");
  if (bundled("ffmpeg")) {
    env.PATH = `${bin}${WIN ? ";" : ":"}${env.PATH ?? ""}`;
    env.HYPERFRAMES_FFMPEG_PATH = bundled("ffmpeg")!;
    env.FFMPEG_PATH = bundled("ffmpeg")!;
    const probe = bundled("ffprobe"); if (probe) env.FFPROBE_PATH = probe;
  }
  return env;
}

/** Map a bare command name to its bundled absolute path when we ship one. */
export function resolveTool(cmd: string): string {
  if (cmd === "ffmpeg" || cmd === "ffprobe") return bundled(cmd) ?? cmd;
  return cmd;
}
