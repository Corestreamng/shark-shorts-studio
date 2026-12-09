/**
 * Where shark-shorts-studio keeps things outside the repo (voices, models, caches), per OS.
 * Override everything with SHARK_SHORTS_STUDIO_DATA (the older SHORTS_STUDIO_DATA still works).
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { ROOT, WORK, hasBin } from "./util.ts";
import { bundled } from "./runtime.ts";

export const IS_WIN = platform() === "win32";
export const IS_MAC = platform() === "darwin";

/**
 * The data folder. Installs made before the rename keep using their existing "shorts-studio" folder
 * (so a downloaded voice isn't orphaned); new installs use "shark-shorts-studio".
 */
const localConfig = () => join(WORK, "config", "studio.local.json");
/** A data folder chosen in the app (Resources → Data folder), stored in the local settings. */
function configuredDataDir(): string | undefined {
  try { const d = JSON.parse(readFileSync(localConfig(), "utf8")).dataDir; return typeof d === "string" && d ? d : undefined; } catch { return undefined; }
}
export function setConfiguredDataDir(dir: string) {
  let cur: any = {};
  try { cur = JSON.parse(readFileSync(localConfig(), "utf8")); } catch { /* new file */ }
  cur.dataDir = dir;
  mkdirSync(join(localConfig(), ".."), { recursive: true });
  writeFileSync(localConfig(), JSON.stringify(cur, null, 2) + "\n");
}

export function dataDir(): string {
  const env = process.env.SHARK_SHORTS_STUDIO_DATA ?? process.env.SHORTS_STUDIO_DATA ?? configuredDataDir();
  if (env) return env;
  const h = homedir();
  const root = IS_WIN ? (process.env.LOCALAPPDATA ?? join(h, "AppData", "Local"))
    : IS_MAC ? join(h, "Library", "Application Support")
    : (process.env.XDG_DATA_HOME ?? join(h, ".local", "share"));
  const now = join(root, "shark-shorts-studio"), legacy = join(root, "shorts-studio");
  return !existsSync(now) && existsSync(legacy) ? legacy : now;
}

/** The managed Python environment that runs the local voice engines. */
export const venvDir = () => join(dataDir(), "venv");
export const venvBin = (name: string) => join(venvDir(), IS_WIN ? "Scripts" : "bin", IS_WIN ? `${name}.exe` : name);
export const voicesDir = () => join(dataDir(), "voices");

/** Folders that may hold Piper voices: the managed one, plus the older ~/.local/share/piper layout. */
export function piperVoiceDirs(): string[] {
  return [join(voicesDir(), "piper"), join(homedir(), ".local", "share", "piper")].filter(d => existsSync(d));
}

/** A Chrome/Chromium the renderer and look review can drive. */
export function chromePath(): string | null {
  if (process.env.HYPERFRAMES_BROWSER_PATH && existsSync(process.env.HYPERFRAMES_BROWSER_PATH)) return process.env.HYPERFRAMES_BROWSER_PATH;
  const pf = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean) as string[];
  const fixed = IS_WIN ? pf.flatMap(p => [join(p, "Google", "Chrome", "Application", "chrome.exe"), join(p, "Chromium", "Application", "chrome.exe"), join(p, "Microsoft", "Edge", "Application", "msedge.exe")])
    : IS_MAC ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", join(homedir(), "Applications", "Google Chrome.app", "Contents", "MacOS", "Google Chrome")]
    : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"];
  for (const c of fixed) if (existsSync(c)) return c;
  for (const b of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) if (hasBin(b)) return b;
  return null;
}

/** The installed Kokoro model, voices and the Python that runs it; null when not set up. */
export function kokoroFiles(): { python: string; script: string; model: string; voices: string } | null {
  const dir = join(voicesDir(), "kokoro");
  const model = process.env.KOKORO_MODEL ?? ["kokoro-v1.0.onnx", "kokoro-v1.0.fp16.onnx", "kokoro-v1.0.int8.onnx"].map(f => join(dir, f)).find(existsSync);
  const voices = process.env.KOKORO_VOICES ?? join(dir, "voices-v1.0.bin");
  const python = bundled("python") ?? venvBin("python");
  if (!model || !existsSync(model) || !existsSync(voices) || !existsSync(python)) return null;
  return { python, script: join(ROOT, "src", "providers", "kokoro_tts.py"), model, voices };
}

/** HyperFrames' CLI as [node, entry.mjs] — spawnable on every OS (the .bin shim is a .cmd on Windows). */
export function hyperframesCmd(): [string, string[]] | null {
  const entry = join(ROOT, "node_modules", "hyperframes", "bin", "hyperframes.mjs");
  return existsSync(entry) ? [process.execPath, [entry]] : null;
}

/** Piper installed by the app's Resources screen (inside the data folder), or null. */
export function piperManagedBin(): string | null {
  const f = join(voicesDir(), "piper-bin", "piper", IS_WIN ? "piper.exe" : "piper");
  return existsSync(f) ? f : null;
}
