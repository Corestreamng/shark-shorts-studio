/**
 * LLM-agnostic text completion with an ordered fallback chain.
 * Claude Code CLI is the primary. Anything that can turn a prompt into text can be added with registerProvider().
 *
 * providers.llm in config:  "auto" (default chain) | "claude-cli" | "claude-cli,gemini" (explicit chain)
 */
import { tmpdir } from "node:os";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { hasBin, runAsync } from "../lib/util.ts";
import { extractJson } from "../pipeline/validate.ts";

export interface LlmRequest { system: string; user: string; /** needs live web search/fetch (only providers with `web` are used) */ web?: boolean; /** image files to look at (only providers with `vision` are used) */ images?: string[]; /** offline stand-in for the "mock" provider */ mock?: () => unknown }
export interface LlmProvider { id: string; label: string; /** can search and read the web */ web?: boolean; /** can look at images */ vision?: boolean; available(): boolean; complete(r: LlmRequest): Promise<string> }

const registry = new Map<string, LlmProvider>();
export const registerProvider = (p: LlmProvider) => registry.set(p.id, p);
export const DEFAULT_CHAIN = ["claude-cli", "anthropic", "gemini", "gemini-cli", "openai", "command"];

const TIMEOUT = 240_000;
const fail = (what: string, r: { status: number | null; stderr?: string; stdout?: string }) =>
  new Error(`${what} failed (${r.status}): ${(r.stderr || r.stdout || "").slice(-400)}`);

// ---- primary: Claude Code CLI (uses your Claude login; no API key)
registerProvider({
  id: "claude-cli", label: "Claude Code", web: true, vision: true, available: () => hasBin("claude"),
  async complete({ system, user, web, images }) {
    const args = ["-p", "--no-session-persistence", "--system-prompt", system];
    // Plain calls get no tools at all; fact checks get web search/fetch only; visual review gets Read on the frame folder only.
    if (images?.length) {
      args.push("--tools", "Read", "--allowedTools", "Read", "--add-dir", ...[...new Set(images.map(f => dirname(f)))]);
      user = `${user}\n\nLOOK AT THESE IMAGES with the Read tool before answering (absolute paths):\n${images.map(f => `- ${f}`).join("\n")}`;
    } else {
      args.push("--tools", web ? "WebSearch,WebFetch" : "");
      if (web) args.push("--allowedTools", "WebSearch", "WebFetch");
    }
    if (process.env.CLAUDE_CLI_MODEL) args.push("--model", process.env.CLAUDE_CLI_MODEL);
    args.push("--output-format", "json");
    const r = await runAsync("claude", args, { input: user, cwd: tmpdir(), timeout: TIMEOUT });
    return parseClaudeCli(r);
  },
});

/**
 * The CLI reports its real outcome as JSON on stdout (stderr only carries notices such as login-expiry warnings).
 * Errors that are worth waiting out (rate limits, overload, 5xx, timeouts) are marked transient so the chain retries.
 */
export function parseClaudeCli(r: { status: number | null; stdout: string; stderr?: string }): string {
  let j: any = null;
  try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { /* not JSON: fall through */ }
  if (j && j.type === "result" && !j.is_error && r.status === 0) return String(j.result ?? "");
  if (!j && r.status === 0) return r.stdout;
  const detail = j ? `${j.subtype ?? "error"}${j.api_error_status ? ` ${j.api_error_status}` : ""}: ${String(j.result ?? j.error ?? "").slice(0, 300)}` : (r.stdout || r.stderr || "").slice(-400);
  if (isQuota(detail)) throw new QuotaError(`Claude usage limit reached${detail.match(/resets[^·.\n]*/i) ? ` (${detail.match(/resets[^·.\n]*/i)![0].trim()})` : ""}. Finished work is kept; run the same command again after the reset.`);
  const e = new Error(`claude CLI failed (${r.status}): ${detail}`) as Error & { transient?: boolean };
  e.transient = isTransient(`${detail} ${j?.api_error_status ?? ""} ${r.status === null ? "timeout" : ""}`);
  throw e;
}

/** A usage/billing quota: waiting minutes won't help, so it is never retried and stops the batch. */
export class QuotaError extends Error { transient = false; quota = true; }
export const isQuota = (s: string) => /hit your .{0,20}limit|usage limit|quota exceeded|insufficient_quota|credit balance/i.test(s);
export const isTransient = (s: string) => !isQuota(s) && /\b(429|5\d\d|529)\b|rate.?limit|overloaded|timeout|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporarily|try again/i.test(s);
const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));
/** Backoff for transient provider errors (ms). Override with LLM_RETRY_MS="1000,2000" (tests use "0"). */
const backoff = () => (process.env.LLM_RETRY_MS ?? "15000,60000,180000").split(",").map(Number).filter(n => n >= 0);

registerProvider({
  id: "anthropic", label: "Anthropic API", web: true, vision: true, available: () => !!process.env.ANTHROPIC_API_KEY,
  async complete({ system, user, web, images }) {
    const content = images?.length ? [...images.map(f => ({ type: "image", source: { type: "base64", media_type: f.endsWith(".png") ? "image/png" : "image/jpeg", data: readFileSync(f).toString("base64") } })), { type: "text", text: user }] : user;
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.SCRIPT_MODEL ?? "claude-sonnet-5-5", max_tokens: web ? 8000 : 4000, system, messages: [{ role: "user", content }], ...(web ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 8 }] } : {}) }),
    });
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const b = await res.json() as { content: { type: string; text?: string }[] };
    return b.content.filter(x => x.type === "text").map(x => x.text).join("");
  },
});

registerProvider({
  id: "gemini", label: "Gemini API", web: true, available: () => !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
  async complete({ system, user, web }) {
    const key = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY)!;
    const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], // Google Search grounding cannot be combined with forced JSON output, so JSON is requested in the prompt instead.
      ...(web ? { tools: [{ google_search: {} }] } : { generationConfig: { responseMimeType: "application/json" } }) }),
    });
    if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return j.candidates?.[0]?.content?.parts?.map(p => p.text ?? "").join("") ?? "";
  },
});

registerProvider({
  id: "gemini-cli", label: "Gemini CLI", available: () => hasBin("gemini"),
  async complete({ system, user }) {
    const r = await runAsync("gemini", ["-p", `${system}\n\n---\n${user}`], { cwd: tmpdir(), timeout: TIMEOUT });
    if (r.status !== 0) throw fail("gemini CLI", r);
    return r.stdout;
  },
});

/** Any OpenAI-compatible endpoint: OpenAI, Ollama (http://localhost:11434/v1), LM Studio, OpenRouter, Groq, … */
registerProvider({
  id: "openai", label: "OpenAI-compatible", available: () => !!(process.env.OPENAI_API_KEY || process.env.OPENAI_BASE_URL),
  async complete({ system, user }) {
    const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.OPENAI_API_KEY ? { authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : {}) },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL ?? "gpt-4o-mini", messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`OpenAI-compatible ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json() as { choices?: { message?: { content?: string } }[] };
    return j.choices?.[0]?.message?.content ?? "";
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
  async complete(r) { if (!r.mock) throw new Error("mock provider has nothing to return"); return JSON.stringify(r.mock()); },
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
/** For the UI/doctor: every provider and whether it is usable right now. */
export function listProviders(setting: string) {
  const chain = new Set(resolveChain(setting).map(p => p.id));
  return [...registry.values()].filter(p => p.id !== "mock").map(p => ({ id: p.id, label: p.label, available: p.available(), inChain: chain.has(p.id) }));
}
export const resolveLlm = (setting: string) => resolveChain(setting)[0]?.id ?? "none";

export interface Attempt { provider: string; ok: boolean; error?: string }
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
          try { text = await p.complete({ ...req, user }); break; } catch (e: any) {
            const transient = e?.transient ?? isTransient(String(e?.message ?? e));
            if (!transient || k >= waits.length) throw e;
            process.stderr.write(`    ${p.id}: transient error, retrying in ${Math.round(waits[k] / 1000)}s (${String(e.message).slice(0, 120)})\n`);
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
