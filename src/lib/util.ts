import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveTool, toolEnv, bundled } from "./runtime.ts";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
/**
 * Where everything the user creates lives: projects, local settings, keys (.env), the server token, uploads, caches.
 * Defaults to the repo folder; an installed app or the Docker image points it at a writable data folder
 * (SHARK_SHORTS_STUDIO_HOME) while ROOT stays the read-only code.
 */
export const WORK = resolve(process.env.SHARK_SHORTS_STUDIO_HOME ?? ROOT);
if (WORK !== ROOT) mkdirSync(WORK, { recursive: true });

/** Optional listener so the API server can stream stage logs to the app. */
export const logSink: { fn: ((line: string) => void) | null } = { fn: null };
const emit = (line: string, err = false) => { logSink.fn?.(line.trim()); (err ? console.warn : console.log)(line); };
/** Format elapsed milliseconds concisely ("850ms", "4.2s", "1m12s"). */
export function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}m${Math.round(s - m * 60).toString().padStart(2, "0")}s`;
}

export const log = {
  step: (m: string) => emit(`\n▶ ${m}`),
  ok: (m: string) => emit(`  ✓ ${m}`),
  warn: (m: string) => emit(`  ! ${m}`, true),
  info: (m: string) => emit(`    ${m}`),
  /** Start a timed span and return an end() helper that logs elapsed duration. */
  span: (label: string) => {
    const t0 = Date.now();
    return {
      ms: () => Date.now() - t0,
      end: (detail = "") => {
        const dt = formatElapsed(Date.now() - t0);
        emit(`    [${label}] done in ${dt}${detail ? ` — ${detail}` : ""}`);
        return Date.now() - t0;
      },
    };
  },
};

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}
export function writeJson(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}
export function ensureDir(p: string) { mkdirSync(p, { recursive: true }); return p; }

/**
 * Windows: npm-installed CLIs (claude, gemini, …) are .cmd shims that can't be spawned directly.
 * Resolve them and run through the shell with each argument quoted.
 */
const winShims = new Map<string, boolean>();
function winSpawn(cmd: string, args: string[]): { cmd: string; args: string[]; shell: boolean; verbatim: boolean } {
  if (process.platform !== "win32" || /[\\/]|\.(exe|com)$/i.test(cmd)) return { cmd, args, shell: false, verbatim: false };
  if (!winShims.has(cmd)) {
    const w = spawnSync("where", [cmd], { encoding: "utf8" });
    const first = (w.stdout ?? "").split(/\r?\n/).find(Boolean) ?? "";
    winShims.set(cmd, /\.(cmd|bat)$/i.test(first) && !/\.exe$/i.test(first));
  }
  if (!winShims.get(cmd)) return { cmd, args, shell: false, verbatim: false };
  // cmd.exe only recognises .cmd shims; pass one verbatim /d /s /c line instead of shell:true,
  // which would forward quoted flags literally to the shim.
  const q = (a: string) => /[\s"]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a;
  const line = [cmd, ...args.map(q)].join(" ");
  return { cmd: process.env.ComSpec || "cmd.exe", args: ["/d", "/s", "/c", `"${line}"`], shell: false, verbatim: true };
}

export function run(cmd: string, args: string[], opts: { cwd?: string; allowFail?: boolean; timeout?: number } = {}) {
  const w = winSpawn(resolveTool(cmd), args);
  const r = spawnSync(w.cmd, w.args, { cwd: opts.cwd, env: toolEnv(), encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: opts.timeout, shell: w.shell, windowsVerbatimArguments: w.verbatim });
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${args.join(" ")} failed (${r.status})\n${r.stderr?.slice(-1500) ?? ""}`);
  }
  return r;
}

export function hasBin(name: string) {
  if ((name === "ffmpeg" || name === "ffprobe") && bundled(name)) return true;
  return spawnSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8" }).status === 0;
}

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "untitled";
}

/** Tiny .env loader (no dependency). Real env vars win. */
export function loadEnv() {
  const p = join(WORK, ".env");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function round(n: number, d = 3) { const f = 10 ** d; return Math.round(n * f) / f; }

/** Stops a program and everything it started, children first: killing only the parent would leave Chrome running. */
export function killTree(pid: number) {
  if (process.platform === "win32") { spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" }); return; }
  let pairs: [number, number][] = [];
  if (process.platform === "linux") { // some shared hosts have no ps
    for (const d of readdirSync("/proc")) if (/^\d+$/.test(d)) {
      try { pairs.push([Number(d), Number(readFileSync(`/proc/${d}/stat`, "utf8").replace(/^.*\) /s, "").split(" ")[1])]); } catch { /* it ended */ }
    }
  } else pairs = (spawnSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" }).stdout ?? "").trim().split("\n").map(l => l.trim().split(/\s+/).map(Number) as [number, number]);
  const all = [pid];
  for (let i = 0; i < all.length; i++) for (const [p, parent] of pairs) if (parent === all[i] && !all.includes(p)) all.push(p);
  for (const p of all.reverse()) try { process.kill(p, "SIGKILL"); } catch { /* already gone */ }
}

/**
 * Non-blocking subprocess (keeps the API server responsive during long LLM calls). Optional stdin.
 * `quiet`: give up when it prints nothing for this many ms; `stalled` in the answer says so.
 */
export function runAsync(cmd: string, args: string[], o: { input?: string; cwd?: string; timeout?: number; quiet?: number } = {}): Promise<{ status: number | null; stdout: string; stderr: string; stalled?: boolean }> {
  return new Promise(resolve => {
    const w = winSpawn(resolveTool(cmd), args);
    const p = spawn(w.cmd, w.args, { cwd: o.cwd, env: toolEnv(), stdio: ["pipe", "pipe", "pipe"], shell: w.shell, windowsVerbatimArguments: w.verbatim });
    let stdout = "", stderr = "", done = false, stalled = false, q: NodeJS.Timeout | undefined;
    const finish = (status: number | null) => { if (!done) { done = true; clearTimeout(t); clearTimeout(q); resolve({ status, stdout, stderr, ...(stalled ? { stalled } : {}) }); } };
    const t = setTimeout(() => { if (p.pid) killTree(p.pid); else p.kill("SIGKILL"); stderr += "\n(timed out)"; finish(null); }, o.timeout ?? 240_000);
    const heard = () => {
      if (!o.quiet || done) return;
      clearTimeout(q);
      q = setTimeout(() => { stalled = true; if (p.pid) killTree(p.pid); stderr += "\n(no progress, stopped)"; finish(null); }, o.quiet);
    };
    heard();
    p.stdout.on("data", d => { stdout += d; heard(); }); p.stderr.on("data", d => { stderr += d; heard(); });
    p.on("error", e => { stderr += String(e); finish(null); });
    p.on("close", c => finish(c));
    p.stdin.on("error", () => {});
    p.stdin.end(o.input ?? "");
  });
}
