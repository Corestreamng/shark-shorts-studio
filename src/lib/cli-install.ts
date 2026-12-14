/**
 * "Add to PATH": make the `shark-shorts-studio-cli` command work in any new terminal, from the app or the CLI.
 *
 * It adds exactly one command and nothing else: never node, ffmpeg or python, and never the app's own folders.
 *   Linux / macOS  a tiny forwarding script at ~/.local/bin/shark-shorts-studio-cli, and (only if ~/.local/bin is not
 *                  already on PATH) a marked block appended to the shell startup files. It is APPENDED to PATH, so it
 *                  can never shadow a command the user already has.
 *   Windows        the folder that holds only the CLI .cmd is added to the USER PATH (the MSI already does this for
 *                  all users; then there is nothing to do).
 * Everything it writes is marked, so removing it deletes only what it added and leaves the rest of the machine as it was.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, platform as osPlatform } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "./util.ts";
import { dataDir } from "./paths.ts";
import { isBundled } from "./runtime.ts";

export const CLI_NAME = "shark-shorts-studio-cli";
const SHIM_MARK = "# shark-shorts-studio cli shim (added by the app; safe to delete)";
const BLOCK_START = "# >>> shark-shorts-studio >>>";
const BLOCK_END = "# <<< shark-shorts-studio <<<";

/** Overridable so tests run in a throw-away folder: platform, home, PATH, and where system packages put commands. */
export interface CliEnv { platform?: NodeJS.Platform; home?: string; path?: string; sysBin?: string }
const ctx = (e: CliEnv = {}) => ({ platform: e.platform ?? osPlatform(), home: e.home ?? homedir(), path: e.path ?? process.env.PATH ?? "", sysBin: e.sysBin ?? "/usr/bin" });

export const pathListAdd = (list: string, dir: string, sep = ";") => list.split(sep).filter(Boolean).some(p => p.replace(/[\\/]+$/, "").toLowerCase() === dir.replace(/[\\/]+$/, "").toLowerCase()) ? list : [...list.split(sep).filter(Boolean), dir].join(sep);
export const pathListRemove = (list: string, dir: string, sep = ";") => list.split(sep).filter(p => p && p.replace(/[\\/]+$/, "").toLowerCase() !== dir.replace(/[\\/]+$/, "").toLowerCase()).join(sep);

/** The program the command should run: the installed app's wrapper, or a generated one for a source checkout. */
export function cliTarget(e: CliEnv = {}, create = false): { path: string; generated: boolean } | null {
  const { platform } = ctx(e);
  const override = process.env.SHARK_SHORTS_STUDIO_CLI;
  if (override && existsSync(override)) return { path: override, generated: false };
  const app = resolve(ROOT, "..");
  const installed = platform === "win32" ? join(app, "bin", `${CLI_NAME}.cmd`)
    : platform === "darwin" ? join(app, "..", "MacOS", CLI_NAME)
    : join(app, CLI_NAME);
  if (isBundled() && existsSync(installed)) return { path: resolve(installed), generated: false };
  // Source checkout: a small wrapper that runs this checkout's CLI with the same Node that is running now.
  const dir = join(dataDir(), "bin");
  const file = join(dir, platform === "win32" ? `${CLI_NAME}.cmd` : CLI_NAME);
  const node = process.execPath, cli = join(ROOT, "src", "cli.ts");
  if (create) {   // only written when the user actually installs, never just to read the status
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, platform === "win32" ? `@echo off\r\n"${node}" "${cli}" %*\r\n` : `#!/bin/sh\nexec "${node}" "${cli}" "$@"\n`);
    if (platform !== "win32") chmodSync(file, 0o755);
  }
  return { path: file, generated: true };
}

const unixLinkDir = (home: string) => join(home, ".local", "bin");
const shimFile = (home: string) => join(unixLinkDir(home), CLI_NAME);

function rcFiles(platform: NodeJS.Platform, home: string, create: boolean): string[] {
  const want = [".bashrc", ".zshrc", ".profile"].map(f => join(home, f));
  const fish = join(home, ".config", "fish", "config.fish");
  const found = want.filter(existsSync).concat(existsSync(fish) ? [fish] : []);
  if (found.length) return found;
  return create ? [join(home, platform === "darwin" ? ".zshrc" : ".profile")] : [];
}
const blockFor = (file: string) => file.endsWith("config.fish")
  ? `${BLOCK_START}\nfish_add_path -a "$HOME/.local/bin"\n${BLOCK_END}\n`
  : `${BLOCK_START}\ncase ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$PATH:$HOME/.local/bin" ;; esac\n${BLOCK_END}\n`;
const hasBlock = (file: string) => existsSync(file) && readFileSync(file, "utf8").includes(BLOCK_START);

function windowsUserPath(): string { return (spawnSync("powershell.exe", ["-NoProfile", "-Command", "[Environment]::GetEnvironmentVariable('Path','User')"], { encoding: "utf8" }).stdout ?? "").trim(); }
function windowsMachinePath(): string { return (spawnSync("powershell.exe", ["-NoProfile", "-Command", "[Environment]::GetEnvironmentVariable('Path','Machine')"], { encoding: "utf8" }).stdout ?? "").trim(); }
function setWindowsUserPath(value: string) {
  // The value travels through an environment variable, never through the command line, so it can't be misparsed.
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", "[Environment]::SetEnvironmentVariable('Path', $env:SSS_NEW_PATH, 'User')"], { encoding: "utf8", env: { ...process.env, SSS_NEW_PATH: value } });
  if (r.status !== 0) throw new Error(`could not update the user PATH: ${(r.stderr || "").trim().slice(0, 200)}`);
}

export interface CliStatus {
  /** false when this engine can't add a command for the person using the app (a remote server, a container). */
  available: boolean;
  reason?: string;
  command: string;
  target?: string;
  /** our command is set up (a shim in ~/.local/bin, or our folder on the Windows PATH) */
  installed: boolean;
  /** a new terminal will find it: on PATH already, set up by a package, or startup files updated */
  ready: boolean;
  /** put there by the system installer (deb/rpm/msi), not by this feature */
  bySystem: boolean;
  detail: string;
}

export function cliStatus(e: CliEnv = {}): CliStatus {
  const c = ctx(e);
  const base = { command: CLI_NAME, installed: false, ready: false, bySystem: false };
  if (process.env.STUDIO_IN_CONTAINER) return { ...base, available: false, reason: "This engine runs on a server, not on the computer you are using.", detail: "" };
  const t = cliTarget(e);
  if (!t) return { ...base, available: false, reason: "No command-line program was found for this install.", detail: "" };
  if (c.platform === "win32") {
    const dir = dirname(t.path);
    const machine = windowsMachinePath(), user = windowsUserPath();
    const sys = !!machine && pathListAdd(machine, dir) === machine;
    const mine = !!user && pathListAdd(user, dir) === user;
    return { ...base, available: true, target: t.path, installed: mine || sys, ready: mine || sys, bySystem: sys && !mine,
      detail: sys && !mine ? "Already on PATH (added by the installer)." : mine ? `On your PATH (${dir}).` : "Not on your PATH yet." };
  }
  if (existsSync(join(c.sysBin, CLI_NAME)) && !existsSync(shimFile(c.home))) return { ...base, available: true, target: t.path, installed: true, ready: true, bySystem: true, detail: "Already on PATH (added by the package)." };
  const shim = existsSync(shimFile(c.home)) && readFileSync(shimFile(c.home), "utf8").includes(SHIM_MARK);
  const onPath = c.path.split(delimiter).some(p => resolve(p) === resolve(unixLinkDir(c.home)));
  const rc = rcFiles(c.platform, c.home, false).some(hasBlock);
  const ready = shim && (onPath || rc);
  return { ...base, available: true, target: t.path, installed: shim, ready, bySystem: false,
    detail: !shim ? "Not on your PATH yet." : ready ? `On your PATH (${shimFile(c.home)}). Open a new terminal window to use it.` : "Command created, but your shell startup files don't add ~/.local/bin to PATH yet." };
}

export function cliInstall(e: CliEnv = {}): CliStatus {
  const c = ctx(e);
  const st = cliStatus(e);
  if (!st.available) throw new Error(st.reason ?? "Not available here.");
  if (st.bySystem) return st;
  const t = cliTarget(e, true)!;
  if (c.platform === "win32") {
    const dir = dirname(t.path);
    setWindowsUserPath(pathListAdd(windowsUserPath(), dir));
    return { ...cliStatus(e), detail: `Added to your PATH (${dir}). Open a new terminal window to use it.` };
  }
  const shim = shimFile(c.home);
  if (existsSync(shim) && !readFileSync(shim, "utf8").includes(SHIM_MARK)) throw new Error(`${shim} already exists and was not created by this app, so it was left alone.`);
  mkdirSync(unixLinkDir(c.home), { recursive: true });
  writeFileSync(shim, `#!/bin/sh\n${SHIM_MARK}\nexec "${t.path}" "$@"\n`);
  chmodSync(shim, 0o755);
  const onPath = c.path.split(delimiter).some(p => resolve(p) === resolve(unixLinkDir(c.home)));
  if (!onPath) {
    for (const f of rcFiles(c.platform, c.home, true)) {
      if (hasBlock(f)) continue;
      mkdirSync(dirname(f), { recursive: true });
      const cur = existsSync(f) ? readFileSync(f, "utf8") : "";
      writeFileSync(f, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}\n${blockFor(f)}`);
    }
  }
  return cliStatus(e);
}

export function cliRemove(e: CliEnv = {}): CliStatus {
  const c = ctx(e);
  if (c.platform === "win32") {
    const t = cliTarget(e);
    if (t) { const u = windowsUserPath(); const next = pathListRemove(u, dirname(t.path)); if (next !== u) setWindowsUserPath(next); }
    return cliStatus(e);
  }
  const shim = shimFile(c.home);
  if (existsSync(shim) && readFileSync(shim, "utf8").includes(SHIM_MARK)) rmSync(shim, { force: true });
  for (const f of rcFiles(c.platform, c.home, false)) {
    if (!hasBlock(f)) continue;
    const text = readFileSync(f, "utf8");
    const a = text.indexOf(BLOCK_START), b = text.indexOf(BLOCK_END);
    if (a >= 0 && b > a) writeFileSync(f, (text.slice(0, a).replace(/\n+$/, "\n") + text.slice(b + BLOCK_END.length).replace(/^\n/, "")) || "");
  }
  return cliStatus(e);
}
