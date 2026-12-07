import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Optional listener so the API server can stream stage logs to the app. */
export const logSink: { fn: ((line: string) => void) | null } = { fn: null };
const emit = (line: string, err = false) => { logSink.fn?.(line.trim()); (err ? console.warn : console.log)(line); };
export const log = {
  step: (m: string) => emit(`\n▶ ${m}`),
  ok: (m: string) => emit(`  ✓ ${m}`),
  warn: (m: string) => emit(`  ! ${m}`, true),
  info: (m: string) => emit(`    ${m}`),
};

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}
export function writeJson(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}
export function ensureDir(p: string) { mkdirSync(p, { recursive: true }); return p; }

export function run(cmd: string, args: string[], opts: { cwd?: string; allowFail?: boolean } = {}) {
  const r = spawnSync(cmd, args, { cwd: opts.cwd, env: process.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${args.join(" ")} failed (${r.status})\n${r.stderr?.slice(-1500) ?? ""}`);
  }
  return r;
}

export function hasBin(name: string) {
  return spawnSync("which", [name], { encoding: "utf8" }).status === 0;
}

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "untitled";
}

/** Tiny .env loader (no dependency). Real env vars win. */
export function loadEnv() {
  const p = join(ROOT, ".env");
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

/** Non-blocking subprocess (keeps the API server responsive during long LLM calls). Optional stdin. */
export function runAsync(cmd: string, args: string[], o: { input?: string; cwd?: string; timeout?: number } = {}): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { cwd: o.cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "", done = false;
    const finish = (status: number | null) => { if (!done) { done = true; clearTimeout(t); resolve({ status, stdout, stderr }); } };
    const t = setTimeout(() => { p.kill("SIGKILL"); stderr += "\n(timed out)"; finish(null); }, o.timeout ?? 240_000);
    p.stdout.on("data", d => (stdout += d)); p.stderr.on("data", d => (stderr += d));
    p.on("error", e => { stderr += String(e); finish(null); });
    p.on("close", c => finish(c));
    p.stdin.on("error", () => {});
    p.stdin.end(o.input ?? "");
  });
}
