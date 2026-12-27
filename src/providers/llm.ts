/**
 * LLM-agnostic text completion with an ordered fallback chain.
 * Claude Code CLI is the primary. Anything that can turn a prompt into text can be added with registerProvider().
 *
 * providers.llm in config:  "auto" (default chain) | "claude-cli" | "claude-cli,gemini" (explicit chain)
 */
import { homedir, tmpdir } from "node:os";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { hasBin, runAsync } from "../lib/util.ts";
import { extractJson } from "../pipeline/validate.ts";

export interface LlmRequest { system: string; user: string; /** needs live web search/fetch (only providers with `web` are used) */ web?: boolean; /** image files to look at (only providers with `vision` are used) */ images?: string[]; /** offline stand-in for the "mock" provider */ mock?: () => unknown }
export interface LlmProvider { id: string; label: string; /** can search and read the web */ web?: boolean; /** can look at images */ vision?: boolean; /** can generate static images via the same API key */ imageGen?: boolean; /** can generate video clips (opt-in only; off by default) */ videoGen?: boolean; available(): boolean; complete(r: LlmRequest): Promise<string> }

const registry = new Map<string, LlmProvider>();
export const registerProvider = (p: LlmProvider) => registry.set(p.id, p);
export const DEFAULT_CHAIN = ["claude-cli", "anthropic", "gemini", "openai", "gemini-cli", "agy", "opencode", "grok", "codex", "aider", "command"];

function standardBinDirs(extraDirs: string[] = []): string[] {
  const h = homedir();
  const dirs = [
    ...extraDirs,
    join(h, ".local", "bin"),
    join(h, ".bun", "bin"),
    join(h, ".npm-global", "bin"),
    join(h, ".cargo", "bin"),
  ];
  if (process.platform === "win32") {
    if (process.env.APPDATA) dirs.push(join(process.env.APPDATA, "npm"));
    if (process.env.LOCALAPPDATA) {
      dirs.push(
        join(process.env.LOCALAPPDATA, "Programs", "cursor", "resources", "app", "bin"),
        join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"),
      );
    }
  } else {
    dirs.push("/opt/homebrew/bin", "/usr/local/bin");
  }
  return dirs;
}

/** Resolve a CLI executable from PATH or common per-user/GUI-safe install dirs on Linux, macOS, and Windows. */
export function findCliBin(names: string[], extraDirs: string[] = []): string | null {
  for (const name of names) if (hasBin(name)) return name;
  const exts = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const dir of standardBinDirs(extraDirs)) {
    for (const name of names) {
      for (const ext of exts) {
        const p = join(dir, `${name}${ext}`);
        if (existsSync(p)) return p;
      }
    }
  }
  return null;
}

const stripExt = (p: string) => basename(p).replace(/\.(exe|cmd|bat)$/i, "").toLowerCase();

export const claudeCliBin = () => findCliBin(["claude"]);
export const geminiCliBin = () => findCliBin(["gemini"]);
export const agyBin = () => findCliBin(["agy"], [join(homedir(), ".gemini", "bin")]);
export const opencodeBin = () => findCliBin(["opencode"], [join(homedir(), ".opencode", "bin")]);
export const grokBin = () => findCliBin(["grok", "cursor-agent"], [join(homedir(), ".grok", "bin"), join(homedir(), ".cursor", "bin")]);
export const codexBin = () => findCliBin(["codex"]);
export const aiderBin = () => findCliBin(["aider"]);

export function providerCliBin(id: string): string | null {
  switch (id) {
    case "claude-cli": return claudeCliBin();
    case "gemini-cli": return geminiCliBin();
    case "agy": return agyBin();
    case "opencode": return opencodeBin();
    case "grok": return grokBin();
    case "codex": return codexBin();
    case "aider": return aiderBin();
    default: return null;
  }
}

export function buildCliArgs(provider: "grok" | "cursor-agent" | "codex" | "aider" | "opencode", prompt: string, model?: string): string[] {
  const m = model?.trim();
  const useModel = !!(m && m !== "default");
  switch (provider) {
    case "cursor-agent": {
      const args = ["-p", "--output-format", "text"];
      if (useModel) args.push("--model", m!);
      args.push(prompt);
      return args;
    }
    case "grok": {
      const args = ["-p", prompt];
      if (useModel) args.push("-m", m!);
      return args;
    }
    case "codex": {
      // `-` reads the prompt from stdin; --skip-git-repo-check avoids crashing in cwd=tmpdir().
      const args = ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral"];
      if (useModel) args.push("-m", m!);
      args.push("-");
      return args;
    }
    case "aider": {
      const args = ["--no-auto-commits", "--yes", "--no-git", "--no-stream", "--no-pretty", "--no-fancy-input"];
      if (useModel) args.push("--model", m!);
      args.push("--message", prompt);
      return args;
    }
    case "opencode": {
      const args = ["run", "--archived", "--format", "json"];
      if (useModel) args.push("-m", m!);
      args.push(prompt);
      return args;
    }
  }
}

export function parsePlainCli(what: string, r: { status: number | null; stdout: string; stderr?: string }): string {
  if (r.status === 0) return r.stdout;
  const detail = (r.stderr || r.stdout || "").slice(-400);
  if (isQuota(detail)) throw new QuotaError(`${what} usage limit reached: ${detail}`);
  const e = new Error(`${what} failed (${r.status}): ${detail}`) as Error & { transient?: boolean };
  e.transient = isTransient(`${detail} ${r.status === null ? "timeout" : ""}`);
  throw e;
}

export function parseModelLines(stdout: string): DiscoveredModel[] {
  const clean = stdout.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "\n");
  const list: DiscoveredModel[] = [];
  for (const raw of clean.split("\n")) {
    const line = raw.trim();
    if (!line || /^[-–—=#]+$/.test(line)) continue;
    const parts = line.split(/\s{2,}|\t+/);
    let id = parts[0]?.trim() ?? "";
    let label = parts[1]?.trim();
    // Handle `model-id - Description` lines (e.g. cursor-agent --list-models).
    if (!label) {
      const dash = id.match(/^([a-z0-9._/:+-]+)\s+[–—-]\s+(.+)$/i);
      if (dash) { id = dash[1]; label = dash[2].trim(); }
    }
    if (!id || !/^[a-z0-9._/:+-]+$/i.test(id)) continue;
    if (/^(fetching|available|models|loading|usage|tip|note|current|default:)$/i.test(id)) continue;
    list.push({ id, ...(label && label !== id ? { label } : {}) });
  }
  return dedupeModels(list);
}

export function parseOpencodeCli(r: { status: number | null; stdout: string; stderr?: string }): string {
  const chunks: string[] = [];
  let errorDetail = "";
  let sawJson = false;
  for (const raw of r.stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith("{")) continue;
    let j: any = null;
    try { j = JSON.parse(line); } catch { continue; }
    if (!j || typeof j !== "object" || typeof j.type !== "string") continue;
    sawJson = true;
    if (j.type === "text" && typeof j.part?.text === "string") chunks.push(j.part.text);
    else if (j.type === "error") {
      errorDetail = String(j.error?.data?.message ?? j.error?.message ?? j.error ?? j.message ?? "error").slice(0, 350);
    }
  }
  if (!errorDetail && r.status === 0) {
    if (sawJson) return chunks.join("");
    const stripped = r.stdout.replace(/^\s*>\s*[^\n]*·[^\n]*\r?\n/, "");
    return stripped.trim() ? stripped : r.stdout;
  }
  const detail = errorDetail || (r.stderr || r.stdout || "").slice(-400);
  if (isQuota(detail)) throw new QuotaError(`OpenCode usage limit reached: ${detail}`);
  const e = new Error(`opencode CLI failed (${r.status}): ${detail}`) as Error & { transient?: boolean };
  e.transient = isTransient(`${detail} ${r.status === null ? "timeout" : ""}`);
  throw e;
}

export function parseAgyCli(r: { status: number | null; stdout: string; stderr?: string }): string {
  let j: any = null;
  try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { /* fall through */ }
  if (j && j.status === "SUCCESS" && typeof j.response === "string") return j.response;
  if (!j && r.status === 0 && r.stdout.trim()) return r.stdout;
  const detail = j ? `${j.status ?? "error"}: ${String(j.error ?? j.response ?? "").slice(0, 300)}` : (r.stderr || r.stdout || "").slice(-400);
  if (isQuota(detail)) throw new QuotaError(`Gemini CLI usage limit reached: ${detail}`);
  const e = new Error(`agy CLI failed (${r.status}): ${detail}`) as Error & { transient?: boolean };
  e.transient = isTransient(detail);
  throw e;
}

const TIMEOUT = 240_000;
const fail = (what: string, r: { status: number | null; stderr?: string; stdout?: string }) =>
  new Error(`${what} failed (${r.status}): ${(r.stderr || r.stdout || "").slice(-400)}`);

// ---- primary: Claude Code CLI (uses your Claude login; no API key)
registerProvider({
  id: "claude-cli", label: "Claude Code", web: true, vision: true, available: () => !!claudeCliBin(),
  async complete({ system, user, web, images }) {
    const bin = claudeCliBin();
    if (!bin) throw new Error("claude CLI not found");
    const args = ["-p", "--no-session-persistence", "--system-prompt", system];
    // Plain calls get no tools at all; fact checks get web search/fetch only; visual review gets Read on the frame folder only.
    if (images?.length) {
      args.push("--tools", "Read", "--allowedTools", "Read", "--add-dir", ...[...new Set(images.map(f => dirname(f)))]);
      user = `${user}\n\nLOOK AT THESE IMAGES with the Read tool before answering (absolute paths):\n${images.map(f => `- ${f}`).join("\n")}`;
    } else {
      args.push("--tools", web ? "WebSearch,WebFetch" : "");
      if (web) args.push("--allowedTools", "WebSearch", "WebFetch");
    }
    const configured = claudeCliConfiguredModel();
    const model = process.env.CLAUDE_CLI_MODEL?.trim() || (configured && configured !== "auto" ? configured : "claude-opus-5-5");
    args.push("--model", model);
    args.push("--output-format", "json");
    // Web-search calls hang when connectors are disabled; fail fast (45s) so callers fall back to HTTP search instead of retrying for 17m.
    const timeout = web ? Number(process.env.CLAUDE_WEB_TIMEOUT_MS ?? 45_000) : TIMEOUT;
    const r = await runAsync(bin, args, { input: user, cwd: tmpdir(), timeout });
    return parseClaudeCli(r, { noTimeoutRetry: !!web });
  },
});

/**
 * The CLI reports its real outcome as JSON on stdout (stderr only carries notices such as login-expiry warnings).
 * Errors that are worth waiting out (rate limits, overload, 5xx, timeouts) are marked transient so the chain retries.
 */
export function parseClaudeCli(r: { status: number | null; stdout: string; stderr?: string }, opts: { noTimeoutRetry?: boolean } = {}): string {
  let j: any = null;
  try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { /* not JSON: fall through */ }
  if (j && j.type === "result" && !j.is_error && r.status === 0) return String(j.result ?? "");
  if (!j && r.status === 0) return r.stdout;
  const detail = j ? `${j.subtype ?? "error"}${j.api_error_status ? ` ${j.api_error_status}` : ""}: ${String(j.result ?? j.error ?? "").slice(0, 300)}` : (r.stdout || r.stderr || "").slice(-400);
  if (isQuota(detail)) throw new QuotaError(`Claude usage limit reached${detail.match(/resets[^·.\n]*/i) ? ` (${detail.match(/resets[^·.\n]*/i)![0].trim()})` : ""}. Finished work is kept; run the same command again after the reset.`);
  const e = new Error(`claude CLI failed (${r.status}): ${detail}`) as Error & { transient?: boolean };
  e.transient = opts.noTimeoutRetry && r.status === null
    ? false
    : isTransient(`${detail} ${j?.api_error_status ?? ""} ${r.status === null ? "timeout" : ""}`);
  throw e;
}

/** A usage/billing quota: waiting minutes won't help, so it is never retried and stops the batch. */
export class QuotaError extends Error { transient = false; quota = true; }
export const isQuota = (s: string) => /hit your .{0,20}limit|usage limit|quota exceeded|exceeded your current quota|RESOURCE_EXHAUSTED|insufficient_quota|credit[s]? balance|too low to continue/i.test(s);
export const isTransient = (s: string) => !isQuota(s) && /\b(429|5\d\d|529)\b|rate.?limit|overloaded|timeout|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporarily|try again/i.test(s);
const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));
/** Token counts per model call, one JSON line each, for whoever set STUDIO_USAGE_FILE (the SaaS backend). */
export function recordUsage(provider: string, model: string, input: unknown, output: unknown) {
  const f = process.env.STUDIO_USAGE_FILE;
  // counted: false marks a call whose size nobody reported (it failed, or the provider left it out).
  if (f) appendFileSync(f, JSON.stringify({ provider, model, input: Number(input) || 0, output: Number(output) || 0, counted: input != null && output != null }) + "\n");
}
/** Where Gemini calls go. A hosted render worker has no internet and no key: it asks the service instead. */
export const geminiBase = () => process.env.GEMINI_BASE_URL?.replace(/\/$/, "") ?? "https://generativelanguage.googleapis.com";
/** Backoff for transient provider errors (ms). Override with LLM_RETRY_MS="1000,2000" (tests use "0"). */
const backoff = () => (process.env.LLM_RETRY_MS ?? "15000,60000,180000").split(",").map(Number).filter(n => n >= 0);

registerProvider({
  id: "anthropic", label: "Anthropic API", web: true, vision: true, available: () => !!process.env.ANTHROPIC_API_KEY,
  async complete({ system, user, web, images }) {
    const content = images?.length ? [...images.map(f => ({ type: "image", source: { type: "base64", media_type: f.endsWith(".png") ? "image/png" : "image/jpeg", data: readFileSync(f).toString("base64") } })), { type: "text", text: user }] : user;
    const res = await fetch(`${process.env.ANTHROPIC_BASE_URL?.replace(/\/$/, "") ?? "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.SCRIPT_MODEL ?? "claude-sonnet-5-5", max_tokens: web ? 8000 : 4000, system, messages: [{ role: "user", content }], ...(web ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 8 }] } : {}) }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) recordUsage("anthropic", process.env.SCRIPT_MODEL ?? "claude-sonnet-5-5", null, null);
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const b = await res.json() as { content: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    recordUsage("anthropic", process.env.SCRIPT_MODEL ?? "claude-sonnet-5-5", b.usage?.input_tokens, b.usage?.output_tokens);
    return b.content.filter(x => x.type === "text").map(x => x.text).join("");
  },
});

registerProvider({
  id: "gemini", label: "Gemini API", web: true, vision: true, imageGen: true, videoGen: true, available: () => !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
  async complete({ system, user, web, images }) {
    const key = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY)!;
    const pinned = process.env.GEMINI_MODEL?.trim();
    const candidates = pinned ? [pinned] : ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
    const parts: Record<string, unknown>[] = [];
    for (const f of images ?? []) {
      const mime = f.toLowerCase().endsWith(".png") ? "image/png" : f.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
      parts.push({ inline_data: { mime_type: mime, data: readFileSync(f).toString("base64") } });
    }
    parts.push({ text: user });
    let lastErr: Error | null = null;
    for (let i = 0; i < candidates.length; i++) {
      const model = candidates[i];
      const res = await fetch(`${geminiBase()}/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts }], // Google Search grounding cannot be combined with forced JSON output, so JSON is requested in the prompt instead.
        ...(web ? { tools: [{ google_search: {} }] } : { generationConfig: { responseMimeType: "application/json" } }) }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok) {
        const j = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } };
        recordUsage("gemini", model, j.usageMetadata?.promptTokenCount, j.usageMetadata && (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0));
        return j.candidates?.[0]?.content?.parts?.map(p => p.text ?? "").join("") ?? "";
      }
      recordUsage("gemini", model, null, null);
      const body = (await res.text()).slice(0, 400);
      if (isQuota(body)) {
        throw new QuotaError(web
          ? "Gemini Search Grounding returned quota exceeded (free tier does not include google_search grounding)."
          : `Gemini API ${res.status}: ${body}`);
      }
      lastErr = new Error(`Gemini API ${res.status} (${model}): ${body}`);
      // On 503/529 high-demand spikes for an unpinned default model, try the next Gemini model before surfacing failure.
      if ((res.status === 503 || res.status === 529) && i < candidates.length - 1) continue;
      throw lastErr;
    }
    throw lastErr ?? new Error("Gemini API failed");
  },
});

registerProvider({
  id: "gemini-cli", label: "Gemini CLI", available: () => !!geminiCliBin(),
  async complete({ system, user }) {
    const bin = geminiCliBin();
    if (!bin) throw new Error("gemini CLI not found");
    const args = ["-p", `${system}\n\n---\n${user}`];
    if (process.env.GEMINI_CLI_MODEL) args.push("-m", process.env.GEMINI_CLI_MODEL);
    const r = await runAsync(bin, args, { cwd: tmpdir(), timeout: TIMEOUT });
    return parsePlainCli("gemini CLI", r);
  },
});

registerProvider({
  id: "agy", label: "Gemini CLI (Antigravity)", available: () => !!agyBin(),
  async complete({ system, user }) {
    const bin = agyBin();
    if (!bin) throw new Error("agy CLI not found (~/.gemini/bin/agy)");
    const prompt = `${system}\n\nRespond directly in one turn with no tool calls, shell commands, or file writes.\n\n---\n${user}`;
    const args = ["-p", prompt, "--disable-slash-commands", "--output-format", "json"];
    const m = process.env.AGY_MODEL?.trim() || process.env.GEMINI_CLI_MODEL?.trim();
    if (m && m !== "default") {
      args.push("--model", m);
      if (!/-(low|medium|high|xhigh)$/i.test(m) && process.env.AGY_EFFORT?.trim()) {
        args.push("--effort", process.env.AGY_EFFORT.trim());
      }
    } else if (process.env.AGY_EFFORT?.trim()) {
      args.push("--effort", process.env.AGY_EFFORT.trim());
    }
    const r = await runAsync(bin, args, { cwd: tmpdir(), timeout: TIMEOUT });
    return parseAgyCli(r);
  },
});

registerProvider({
  id: "opencode", label: "OpenCode CLI", available: () => !!opencodeBin(),
  async complete({ system, user }) {
    const bin = opencodeBin();
    if (!bin) throw new Error("opencode CLI not found (~/.opencode/bin/opencode)");
    const prompt = `${system}\n\nRespond directly in one turn with no tool calls or file writes.\n\n---\n${user}`;
    const args = buildCliArgs("opencode", prompt, process.env.OPENCODE_MODEL);
    const r = await runAsync(bin, args, { cwd: tmpdir(), timeout: TIMEOUT });
    return parseOpencodeCli(r);
  },
});

registerProvider({
  id: "grok", label: "Grok Build / Cursor CLI", available: () => !!grokBin(),
  async complete({ system, user }) {
    const bin = grokBin();
    if (!bin) throw new Error("grok or cursor-agent CLI not found");
    const kind = stripExt(bin) === "cursor-agent" ? "cursor-agent" : "grok";
    const prompt = `${system}\n\nRespond directly in one turn with no tool calls or file writes.\n\n---\n${user}`;
    const args = buildCliArgs(kind, prompt, process.env.GROK_MODEL);
    const r = await runAsync(bin, args, { cwd: tmpdir(), timeout: TIMEOUT });
    return parsePlainCli(`${kind} CLI`, r);
  },
});

registerProvider({
  id: "codex", label: "Codex CLI", available: () => !!codexBin(),
  async complete({ system, user }) {
    const bin = codexBin();
    if (!bin) throw new Error("codex CLI not found");
    const prompt = `${system}\n\nRespond directly in one turn with no tool calls or file writes.\n\n---\n${user}`;
    const args = buildCliArgs("codex", prompt, process.env.CODEX_MODEL);
    const r = await runAsync(bin, args, { input: prompt, cwd: tmpdir(), timeout: TIMEOUT });
    return parsePlainCli("codex CLI", r);
  },
});

registerProvider({
  id: "aider", label: "Aider CLI", available: () => !!aiderBin(),
  async complete({ system, user }) {
    const bin = aiderBin();
    if (!bin) throw new Error("aider CLI not found");
    const prompt = `${system}\n\nRespond directly with no file edits.\n\n---\n${user}`;
    const args = buildCliArgs("aider", prompt, process.env.AIDER_MODEL);
    const r = await runAsync(bin, args, { cwd: tmpdir(), timeout: TIMEOUT });
    return parsePlainCli("aider CLI", r);
  },
});

/** Any OpenAI-compatible endpoint: OpenAI, Ollama (http://localhost:11434/v1), LM Studio, OpenRouter, Groq, … */
registerProvider({
  id: "openai", label: "OpenAI-compatible", vision: true, imageGen: true, available: () => !!(process.env.OPENAI_API_KEY || process.env.OPENAI_BASE_URL),
  async complete({ system, user, images }) {
    const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const model = process.env.OPENAI_MODEL?.trim() || "auto";
    const candidates = model === "auto" ? ["auto", "claude-sonnet-4-5"] : [model];
    const userContent: unknown = images?.length
      ? [
          ...images.map(f => {
            const mime = f.toLowerCase().endsWith(".png") ? "image/png" : f.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
            return { type: "image_url", image_url: { url: `data:${mime};base64,${readFileSync(f).toString("base64")}` } };
          }),
          { type: "text", text: user },
        ]
      : user;
    let lastErr: Error | null = null;
    for (let i = 0; i < candidates.length; i++) {
      const m = candidates[i];
      try {
        const res = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(process.env.OPENAI_API_KEY ? { authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : {}) },
          body: JSON.stringify({ model: m, messages: [{ role: "system", content: system }, { role: "user", content: userContent }] }),
          signal: AbortSignal.timeout(150_000),
        });
        if (res.ok) {
          const j = await res.json() as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
          recordUsage("openai", m, j.usage?.prompt_tokens, j.usage?.completion_tokens);
          return j.choices?.[0]?.message?.content ?? "";
        }
        recordUsage("openai", m, null, null);
        const detail = (await res.text()).slice(0, 350);
        if (isQuota(detail)) throw new QuotaError(`OpenAI-compatible ${res.status}: ${detail}`);
        const err = new Error(`OpenAI-compatible ${res.status} (${m}): ${detail}`) as Error & { transient?: boolean };
        err.transient = res.status === 429 || res.status >= 500 || isTransient(detail);
        lastErr = err;
        if (err.transient && i < candidates.length - 1) continue;
        throw err;
      } catch (e: any) {
        if (e instanceof QuotaError) throw e;
        const msg = String(e?.message ?? e);
        const err = (e instanceof Error ? e : new Error(msg)) as Error & { transient?: boolean };
        err.transient = err.transient ?? (/timeout|abort/i.test(msg) || isTransient(msg));
        lastErr = err;
        if (err.transient && i < candidates.length - 1) continue;
        throw err;
      }
    }
    throw lastErr ?? new Error("OpenAI-compatible failed");
  },
});

/** Escape hatch: LLM_COMMAND="ollama run llama3" — prompt goes to stdin, answer read from stdout. */
registerProvider({
  id: "command", label: "Custom command", available: () => !!process.env.LLM_COMMAND,
  async complete({ system, user }) {
    const [bin, ...args] = process.env.LLM_COMMAND!.trim().split(/\s+/);
    const r = await runAsync(bin, args, { input: `${system}\n\n---\n${user}`, cwd: tmpdir(), timeout: TIMEOUT });
    if (r.status !== 0) throw fail(bin, r);
    return r.stdout;
  },
});

registerProvider({
  id: "mock", label: "Offline mock", available: () => true,
  async complete(r) {
    if (!r.mock) throw new Error("mock provider has nothing to return");
    const text = JSON.stringify(r.mock());
    recordUsage("mock", "mock", Math.ceil((r.system.length + r.user.length) / 4), Math.ceil(text.length / 4));   // so allowances can be tested offline
    return text;
  },
});

// ---- chain resolution
export function parseSetting(setting: string): { ids: string[]; explicit: boolean } {
  if (!setting || setting === "auto") return { ids: DEFAULT_CHAIN, explicit: false };
  return { ids: setting.split(",").map(s => s.trim()).filter(Boolean), explicit: true };
}
export function resolveChain(setting: string): LlmProvider[] {
  const { ids, explicit } = parseSetting(setting);
  return ids.map(id => {
    const p = registry.get(id);
    if (!p) throw new Error(`Unknown llm provider "${id}". Known: ${[...registry.keys()].join(", ")}`);
    return p;
  }).filter(p => explicit || p.available());
}
export interface DiscoveredModel { id: string; label?: string }
export interface ProviderModelCatalog {
  current: string;
  isDefault: boolean;
  envKey?: string;
  baseUrl?: string;
  available: boolean;
  models: DiscoveredModel[];
  error?: string;
}
export interface LocalLlmSource {
  id: string;
  label: string;
  provider: "openai" | "command";
  baseUrl?: string;
  command?: string;
  reachable: boolean;
  models: DiscoveredModel[];
}

function claudeCliConfiguredModel(): string {
  try {
    const f = join(homedir(), ".claude", "settings.json");
    if (!existsSync(f)) return "";
    const j = JSON.parse(readFileSync(f, "utf8")) as { model?: string };
    return typeof j.model === "string" ? j.model.trim() : "";
  } catch {
    return "";
  }
}

export function activeModelOf(id: string): { model: string; isDefault: boolean; envKey?: string; baseUrl?: string } {
  switch (id) {
    case "claude-cli": {
      const explicit = process.env.CLAUDE_CLI_MODEL?.trim() ?? "";
      const configured = claudeCliConfiguredModel();
      const fallback = configured && configured !== "auto" ? configured : "claude-opus-5-5";
      return { model: explicit || fallback, isDefault: !explicit, envKey: "CLAUDE_CLI_MODEL" };
    }
    case "anthropic": {
      const explicit = process.env.SCRIPT_MODEL?.trim() ?? "";
      return { model: explicit || "claude-sonnet-5-5", isDefault: !explicit, envKey: "SCRIPT_MODEL" };
    }
    case "gemini": {
      const explicit = process.env.GEMINI_MODEL?.trim() ?? "";
      return { model: explicit || "gemini-flash-latest", isDefault: !explicit, envKey: "GEMINI_MODEL" };
    }
    case "gemini-cli": {
      const explicit = process.env.GEMINI_CLI_MODEL?.trim() ?? "";
      return { model: explicit || "default", isDefault: !explicit, envKey: "GEMINI_CLI_MODEL" };
    }
    case "agy": {
      const explicit = (process.env.AGY_MODEL ?? process.env.GEMINI_CLI_MODEL)?.trim() ?? "";
      return { model: explicit || "default", isDefault: !explicit, envKey: "AGY_MODEL" };
    }
    case "opencode": {
      const explicit = process.env.OPENCODE_MODEL?.trim() ?? "";
      return { model: explicit || "default", isDefault: !explicit, envKey: "OPENCODE_MODEL" };
    }
    case "grok": {
      const explicit = process.env.GROK_MODEL?.trim() ?? "";
      return { model: explicit || "default", isDefault: !explicit, envKey: "GROK_MODEL" };
    }
    case "codex": {
      const explicit = process.env.CODEX_MODEL?.trim() ?? "";
      return { model: explicit || "default", isDefault: !explicit, envKey: "CODEX_MODEL" };
    }
    case "aider": {
      const explicit = process.env.AIDER_MODEL?.trim() ?? "";
      return { model: explicit || "default", isDefault: !explicit, envKey: "AIDER_MODEL" };
    }
    case "openai": {
      const explicit = process.env.OPENAI_MODEL?.trim() ?? "";
      const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
      return { model: explicit || "gpt-4o-mini", isDefault: !explicit, envKey: "OPENAI_MODEL", baseUrl };
    }
    case "command": {
      const cmd = process.env.LLM_COMMAND?.trim() ?? "";
      return { model: cmd, isDefault: false, envKey: "LLM_COMMAND" };
    }
    default:
      return { model: "", isDefault: true };
  }
}

/** For the UI/doctor: every provider, whether it is usable right now, and which model it resolves to. */
export function listProviders(setting: string) {
  const chain = new Set(resolveChain(setting).map(p => p.id));
  return [...registry.values()].filter(p => p.id !== "mock").map(p => {
    const m = activeModelOf(p.id);
    const bin = providerCliBin(p.id);
    return {
      id: p.id, label: p.label, available: p.available(), inChain: chain.has(p.id),
      web: !!p.web, vision: !!p.vision, imageGen: !!p.imageGen, videoGen: !!p.videoGen,
      model: m.model, isDefault: m.isDefault, envKey: m.envKey,
      ...(m.baseUrl ? { baseUrl: m.baseUrl } : {}),
      ...(bin ? { detectedBin: basename(bin) } : {}),
    };
  });
}
export const resolveLlm = (setting: string) => resolveChain(setting)[0]?.id ?? "none";

async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 5000): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 180)}`);
  return await res.json();
}

function dedupeModels(list: DiscoveredModel[]): DiscoveredModel[] {
  const seen = new Set<string>();
  const out: DiscoveredModel[] = [];
  for (const m of list) {
    const id = m.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, ...(m.label && m.label !== id ? { label: m.label } : {}) });
  }
  return out;
}

async function fetchOpenAiCompatModels(baseUrl: string, apiKey?: string, timeoutMs = 4000): Promise<DiscoveredModel[]> {
  const clean = baseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = apiKey ? { authorization: `Bearer ${apiKey}` } : {};
  try {
    const j = await fetchJson(`${clean}/models`, { headers }, timeoutMs);
    const arr = Array.isArray(j?.data) ? j.data : (Array.isArray(j?.models) ? j.models : []);
    if (arr.length) return dedupeModels(arr.map((x: any) => ({ id: String(x.id ?? x.name ?? ""), label: typeof x.display_name === "string" ? x.display_name : undefined })));
  } catch (e) {
    // Some local Ollama URLs end cleanly with /v1 or without /v1; try Ollama /api/tags before failing.
    try {
      const origin = new URL(clean).origin;
      const tags = await fetchJson(`${origin}/api/tags`, {}, timeoutMs);
      if (Array.isArray(tags?.models)) return dedupeModels(tags.models.map((x: any) => ({ id: String(x.name ?? x.model ?? "") })));
    } catch {
      throw e;
    }
  }
  return [];
}

/** Probe local LLM runtimes (Ollama, LM Studio) cleanly with short localhost timeouts. */
export async function detectLocalSources(): Promise<LocalLlmSource[]> {
  const sources: LocalLlmSource[] = [];
  const probes = await Promise.all([
    (async (): Promise<LocalLlmSource> => {
      try {
        const j = await fetchJson("http://127.0.0.1:11434/api/tags", {}, 900);
        const models = dedupeModels(((j?.models as any[]) ?? []).map(m => ({ id: String(m.name ?? m.model ?? "") })));
        return { id: "ollama", label: "Ollama (local)", provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", reachable: true, models };
      } catch {
        return { id: "ollama", label: "Ollama (local)", provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", reachable: false, models: [] };
      }
    })(),
    (async (): Promise<LocalLlmSource> => {
      try {
        const j = await fetchJson("http://127.0.0.1:1234/v1/models", {}, 900);
        const models = dedupeModels(((j?.data as any[]) ?? []).map(m => ({ id: String(m.id ?? "") })));
        return { id: "lmstudio", label: "LM Studio (local)", provider: "openai", baseUrl: "http://127.0.0.1:1234/v1", reachable: true, models };
      } catch {
        return { id: "lmstudio", label: "LM Studio (local)", provider: "openai", baseUrl: "http://127.0.0.1:1234/v1", reachable: false, models: [] };
      }
    })(),
  ]);
  for (const s of probes) if (s.reachable) sources.push(s);
  if (!sources.some(s => s.id === "ollama") && hasBin("ollama")) {
    const r = await runAsync("ollama", ["list"], { timeout: 1500 });
    if (r.status === 0) {
      const models = dedupeModels(r.stdout.split(/\r?\n/).slice(1).map(l => l.trim().split(/\s+/)[0]).filter(Boolean).map(id => ({ id })));
      sources.push({ id: "ollama-cli", label: "Ollama CLI", provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", reachable: false, models });
    }
  }
  return sources;
}

/** Dynamically query available models for connected providers and running local sources. */
export async function discoverProviderModels(setting: string, opts: { provider?: string; baseUrl?: string } = {}) {
  const only = opts.provider?.trim();
  const want = (id: string) => !only || only === id;
  const result: Record<string, ProviderModelCatalog> = {};

  const jobs: Promise<void>[] = [];

  if (want("claude-cli")) {
    const cur = activeModelOf("claude-cli");
    const avail = registry.get("claude-cli")!.available();
    const list: DiscoveredModel[] = [
      { id: "default", label: "CLI default" },
      { id: "sonnet", label: "Claude Sonnet (alias)" },
      { id: "opus", label: "Claude Opus (alias)" },
      { id: "haiku", label: "Claude Haiku (alias)" },
    ];
    if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
    result["claude-cli"] = { ...cur, available: avail, models: avail ? dedupeModels(list) : [] };
  }

  if (want("gemini-cli")) {
    const cur = activeModelOf("gemini-cli");
    const avail = registry.get("gemini-cli")!.available();
    const list: DiscoveredModel[] = [
      { id: "default", label: "Gemini CLI default" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite" },
    ];
    if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
    result["gemini-cli"] = { ...cur, available: avail, models: avail ? dedupeModels(list) : [] };
  }

  if (want("agy")) {
    const cur = activeModelOf("agy");
    const bin = agyBin();
    const avail = !!bin;
    if (!avail) {
      result.agy = { ...cur, available: false, models: [] };
    } else {
      jobs.push((async () => {
        const list: DiscoveredModel[] = [{ id: "default", label: "Antigravity / Gemini default" }];
        try {
          const r = await runAsync(bin!, ["models"], { cwd: tmpdir(), timeout: 15000 });
          if (r.status === 0) {
            const clean = r.stdout.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "\n");
            for (const line of clean.split("\n")) {
              const parts = line.trim().split(/\s{2,}|\t+/);
              if (parts[0] && /^[a-z0-9._-]+$/i.test(parts[0]) && !/^(fetching|available|models)$/i.test(parts[0])) {
                list.push({ id: parts[0], label: parts[1]?.trim() || parts[0] });
              }
            }
          }
        } catch { /* keep fallback list */ }
        if (list.length === 1) {
          list.push(
            { id: "gemini-4-hydrogen-high", label: "Gemini 4 Hydrogen (High)" },
            { id: "gemini-4-hydrogen-medium", label: "Gemini 4 Hydrogen (Medium)" },
            { id: "gemini-4-hydrogen-low", label: "Gemini 4 Hydrogen (Low)" },
          );
        }
        if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
        result.agy = { ...cur, available: true, models: dedupeModels(list) };
      })());
    }
  }

  if (want("opencode")) {
    const cur = activeModelOf("opencode");
    const bin = opencodeBin();
    if (!bin) {
      result.opencode = { ...cur, available: false, models: [] };
    } else {
      jobs.push((async () => {
        const list: DiscoveredModel[] = [{ id: "default", label: "OpenCode CLI default" }];
        let error: string | undefined;
        try {
          const r = await runAsync(bin, ["models"], { cwd: tmpdir(), timeout: 15000 });
          if (r.status === 0) list.push(...parseModelLines(r.stdout));
          else error = (r.stderr || r.stdout || `exit ${r.status}`).slice(0, 180);
        } catch (e: any) { error = String(e?.message ?? e).slice(0, 180); }
        if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
        result.opencode = { ...cur, available: true, models: dedupeModels(list), ...(error ? { error } : {}) };
      })());
    }
  }

  if (want("grok")) {
    const cur = activeModelOf("grok");
    const bin = grokBin();
    if (!bin) {
      result.grok = { ...cur, available: false, models: [] };
    } else {
      const isCursor = stripExt(bin) === "cursor-agent";
      jobs.push((async () => {
        const list: DiscoveredModel[] = [{ id: "default", label: isCursor ? "Cursor CLI default" : "Grok CLI default" }];
        let error: string | undefined;
        if (isCursor) {
          try {
            const r = await runAsync(bin, ["--list-models"], { cwd: tmpdir(), timeout: 15000 });
            if (r.status === 0) list.push(...parseModelLines(r.stdout));
            else error = (r.stderr || r.stdout || `exit ${r.status}`).slice(0, 180);
          } catch (e: any) { error = String(e?.message ?? e).slice(0, 180); }
        }
        if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
        result.grok = { ...cur, available: true, models: dedupeModels(list), ...(error ? { error } : {}) };
      })());
    }
  }

  if (want("codex")) {
    const cur = activeModelOf("codex");
    const avail = !!codexBin();
    const list: DiscoveredModel[] = [{ id: "default", label: "Codex CLI default" }];
    if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
    result.codex = { ...cur, available: avail, models: avail ? dedupeModels(list) : [] };
  }

  if (want("aider")) {
    const cur = activeModelOf("aider");
    const avail = !!aiderBin();
    const list: DiscoveredModel[] = [{ id: "default", label: "Aider CLI default" }];
    if (cur.model && cur.model !== "default") list.unshift({ id: cur.model });
    result.aider = { ...cur, available: avail, models: avail ? dedupeModels(list) : [] };
  }

  if (want("gemini")) {
    const cur = activeModelOf("gemini");
    const key = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY)?.trim();
    if (!key) {
      result.gemini = { ...cur, available: false, models: [] };
    } else {
      jobs.push((async () => {
        try {
          const j = await fetchJson("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", { headers: { "x-goog-api-key": key } });
          const raw = ((j?.models as any[]) ?? []).filter(m => {
            const id = String(m.name ?? "").replace(/^models\//, "");
            const methodsOk = !Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes("generateContent");
            const textModel = !/-(tts|image)\b|nano-banana|lyria|robotics|computer-use|antigravity|deep-research|embedding|native-audio|transcribe|\blive\b|\bgenie\b/i.test(id);
            return methodsOk && textModel;
          });
          const mapped = raw.map(m => ({ id: String(m.name ?? "").replace(/^models\//, ""), label: typeof m.displayName === "string" ? m.displayName : undefined }));
          mapped.unshift({ id: "gemini-flash-latest", label: "Gemini Flash Latest (default)" }, { id: "gemini-pro-latest", label: "Gemini Pro Latest" });
          if (cur.model) mapped.unshift({ id: cur.model });
          result.gemini = { ...cur, available: true, models: dedupeModels(mapped) };
        } catch (e: any) {
          result.gemini = { ...cur, available: true, models: dedupeModels([{ id: cur.model }, { id: "gemini-flash-latest", label: "Gemini Flash Latest (default)" }]), error: String(e?.message ?? e) };
        }
      })());
    }
  }

  if (want("anthropic")) {
    const cur = activeModelOf("anthropic");
    const key = process.env.ANTHROPIC_API_KEY?.trim();
    if (!key) {
      result.anthropic = { ...cur, available: false, models: [] };
    } else {
      jobs.push((async () => {
        try {
          const j = await fetchJson("https://api.anthropic.com/v1/models?limit=50", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } });
          const mapped = ((j?.data as any[]) ?? []).map(m => ({ id: String(m.id ?? ""), label: typeof m.display_name === "string" ? m.display_name : undefined }));
          if (cur.model) mapped.unshift({ id: cur.model });
          result.anthropic = { ...cur, available: true, models: dedupeModels(mapped) };
        } catch (e: any) {
          result.anthropic = { ...cur, available: true, models: dedupeModels([{ id: cur.model }]), error: String(e?.message ?? e) };
        }
      })());
    }
  }

  if (want("openai")) {
    const cur = activeModelOf("openai");
    const baseUrl = (opts.baseUrl?.trim() || process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
    const key = process.env.OPENAI_API_KEY?.trim();
    const configured = !!(key || process.env.OPENAI_BASE_URL?.trim() || opts.baseUrl?.trim());
    if (!configured) {
      result.openai = { ...cur, baseUrl, available: false, models: [] };
    } else {
      jobs.push((async () => {
        try {
          const models = await fetchOpenAiCompatModels(baseUrl, key);
          if (cur.model && (!opts.baseUrl || opts.baseUrl.trim() === cur.baseUrl)) models.unshift({ id: cur.model });
          result.openai = { ...cur, baseUrl, available: true, models: dedupeModels(models) };
        } catch (e: any) {
          result.openai = { ...cur, baseUrl, available: !!(key || process.env.OPENAI_BASE_URL?.trim()), models: cur.model ? [{ id: cur.model }] : [], error: String(e?.message ?? e) };
        }
      })());
    }
  }

  let localSources: LocalLlmSource[] = [];
  jobs.push((async () => { localSources = await detectLocalSources(); })());
  await Promise.all(jobs);

  const resolvedId = resolveLlm(setting);
  const activeMeta = activeModelOf(resolvedId);
  const providerObj = registry.get(resolvedId);

  return {
    active: {
      provider: resolvedId,
      label: providerObj?.label ?? resolvedId,
      model: activeMeta.model,
      isDefault: activeMeta.isDefault,
      ...(activeMeta.envKey ? { envKey: activeMeta.envKey } : {}),
      ...(activeMeta.baseUrl ? { baseUrl: activeMeta.baseUrl } : {}),
    },
    providers: result,
    localSources,
  };
}

export interface Attempt { provider: string; ok: boolean; error?: string }
/**
 * Ask the chain for raw text (used for complete single-file HTML continuous films).
 * Retries transient errors per provider, falling back down the chain on failure.
 */
export async function completeText(setting: string, req: LlmRequest): Promise<{ text: string; provider: string; attempts: Attempt[] }> {
  const chain = resolveChain(setting).filter(p => (!req.web || p.web) && (!req.images?.length || p.vision));
  if (!chain.length) throw new Error("No LLM is available. Configure a provider in Settings.");
  const attempts: Attempt[] = [];
  for (const p of chain) {
    const waits = backoff();
    try {
      let text = "";
      for (let k = 0; ; k++) {
        const t0 = Date.now();
        try {
          text = await p.complete(req);
          if (process.env.STUDIO_VERBOSE !== "0" && p.id !== "mock") {
            process.stderr.write(`    [llm] ${p.id} (${activeModelOf(p.id).model}) ${req.web ? "web " : ""}${req.images?.length ? `vision(${req.images.length}) ` : ""}${((Date.now() - t0) / 1000).toFixed(1)}s (${req.user.length}→${text.length}c)\n`);
          }
          break;
        } catch (e: any) {
          const transient = e?.transient ?? isTransient(String(e?.message ?? e));
          process.stderr.write(`    [llm] ${p.id} failed in ${((Date.now() - t0) / 1000).toFixed(1)}s${transient && k < waits.length ? ` (retrying in ${Math.round(waits[k] / 1000)}s)` : ""}: ${String(e.message).slice(0, 140)}\n`);
          if (!transient || k >= waits.length) throw e;
          await sleep(waits[k]);
        }
      }
      attempts.push({ provider: p.id, ok: true });
      return { text, provider: p.id, attempts };
    } catch (e: any) {
      const msg = String(e.message ?? e);
      attempts.push({ provider: p.id, ok: false, error: msg.slice(0, 300) });
      if (e instanceof QuotaError && chain.length === 1) throw e;
    }
  }
  throw new Error("Every LLM failed:\n" + attempts.filter(a => !a.ok).map(a => ` - ${a.provider}: ${a.error}`).join("\n"));
}

/**
 * Ask the chain for JSON and validate it. Each provider gets one self-repair retry that feeds back the exact
 * validation error; if it still fails we move to the next provider.
 */
export async function completeJson<T>(setting: string, req: LlmRequest, validate: (x: unknown) => T) {
  const chain = resolveChain(setting).filter(p => (!req.web || p.web) && (!req.images?.length || p.vision));
  if (req.images?.length && !chain.length) throw new Error("No AI that can look at images is available (needs Claude Code or the Anthropic API).");
  if (req.web && !chain.length) throw new Error("No web-capable AI is available (needs Claude Code).");
  if (!chain.length) throw new Error("No LLM is available. Install/login to Claude Code (`claude`), or add a key in Settings.");
  const attempts: Attempt[] = [];
  for (const p of chain) {
    let user = req.user;
    const waits = backoff();
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      try {
        let text = "";
        for (let k = 0; ; k++) {
          const t0 = Date.now();
          try {
            text = await p.complete({ ...req, user });
            if (process.env.STUDIO_VERBOSE !== "0" && p.id !== "mock") {
              process.stderr.write(`    [llm] ${p.id} (${activeModelOf(p.id).model}) ${req.web ? "web " : ""}${req.images?.length ? `vision(${req.images.length}) ` : ""}${((Date.now() - t0) / 1000).toFixed(1)}s (${user.length}→${text.length}c)${tryNo > 0 ? " [repair]" : ""}\n`);
            }
            break;
          } catch (e: any) {
            const transient = e?.transient ?? isTransient(String(e?.message ?? e));
            process.stderr.write(`    [llm] ${p.id} failed in ${((Date.now() - t0) / 1000).toFixed(1)}s${transient && k < waits.length ? ` (retrying in ${Math.round(waits[k] / 1000)}s)` : ""}: ${String(e.message).slice(0, 140)}\n`);
            if (!transient || k >= waits.length) throw e;
            await sleep(waits[k]);
          }
        }
        const value = validate(extractJson(text));
        attempts.push({ provider: p.id, ok: true });
        return { value, provider: p.id, attempts, repaired: tryNo > 0 };
      } catch (e: any) {
        const msg = String(e.message ?? e);
        attempts.push({ provider: p.id, ok: false, error: msg.slice(0, 300) });
        if (e instanceof QuotaError && chain.length === 1) throw e;
        if (!/Invalid script|JSON|Unexpected|position/i.test(msg)) break; // transport/auth error: next provider, no repair
        user = `${req.user}\n\nYour previous answer was rejected: ${msg.slice(0, 600)}\nReturn ONLY the corrected JSON.`;
      }
    }
  }
  throw new Error("Every LLM failed:\n" + attempts.filter(a => !a.ok).map(a => ` - ${a.provider}: ${a.error}`).join("\n"));
}
