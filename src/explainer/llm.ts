/**
 * The explainer-video skill always runs through the configured local OpenAI-compatible endpoint.
 * No Claude CLI / other provider fallback is allowed here: the local endpoint must do the LLM work.
 */
import { loadEnv } from "../lib/util.ts";
import { recordUsage } from "../providers/llm.ts";

export interface LocalCompletion {
  text: string;
  model: string;
  routedVia?: string;
  elapsedMs: number;
  attempts: number;
  usage?: Record<string, any>;
}

export interface LocalCompletionOptions {
  system: string;
  user: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  retries?: number;
  log?: (msg: string) => void;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function localEndpointConfig() {
  loadEnv();
  const base = (process.env.OPENAI_BASE_URL?.trim() || "http://127.0.0.1:31415/v1").replace(/\/+$/, "");
  const key = process.env.OPENAI_API_KEY?.trim() || "";
  const model = process.env.OPENAI_MODEL?.trim() || "auto";
  return { base, key, model };
}

function extractRouted(body: any): string | undefined {
  const routed = body?._routed_via ?? body?.routed_via ?? body?.routing;
  if (!routed) return undefined;
  if (typeof routed === "string") return routed;
  if (typeof routed === "object") return String(routed.model ?? routed.provider ?? JSON.stringify(routed)).slice(0, 160);
  return undefined;
}

export async function callLocalOpenAI(o: LocalCompletionOptions): Promise<LocalCompletion> {
  const cfg = localEndpointConfig();
  const model = o.model?.trim() || cfg.model;
  const retries = o.retries ?? 4;
  const timeoutMs = o.timeoutMs ?? 200_000;
  const started = Date.now();
  let lastErr: Error | null = null;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${cfg.base}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}),
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: o.system }, { role: "user", content: o.user }],
          temperature: o.temperature ?? 0.65,
          ...(o.maxTokens ? { max_tokens: o.maxTokens } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const raw = await res.text();
      let body: any = null;
      try { body = JSON.parse(raw); } catch { /* keep raw */ }
      recordUsage("openai", String(body?.model ?? model), body?.usage?.prompt_tokens, body?.usage?.completion_tokens);
      if (res.ok) {
        const text = body?.choices?.[0]?.message?.content ?? "";
        if (!text || typeof text !== "string") throw new Error(`Local endpoint returned empty content (model ${body?.model ?? model})`);
        return {
          text,
          model: String(body?.model ?? model),
          ...(extractRouted(body) ? { routedVia: extractRouted(body) } : {}),
          elapsedMs: Date.now() - started,
          attempts: attempt,
          ...(body?.usage ? { usage: body.usage } : {}),
        };
      }
      const detail = (body?.error?.message ? JSON.stringify(body.error) : raw).slice(0, 500);
      const transient = res.status === 429 || res.status >= 500 || /timeout|rate.?limit|cooldown|paused|try again|abort/i.test(detail);
      const err = new Error(`Local OpenAI endpoint ${res.status} (${model}): ${detail}`) as Error & { transient?: boolean };
      err.transient = transient;
      lastErr = err;
      if (!transient || attempt === retries) throw err;
      const wait = Math.min(20_000, 1500 * 2 ** (attempt - 1));
      o.log?.(`local endpoint ${res.status}; retrying in ${Math.round(wait / 1000)}s (attempt ${attempt}/${retries})`);
      await sleep(wait);
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      if (lastErr && e === lastErr) throw e;
      const transient = /timeout|abort|ECONN|fetch failed|socket|network|terminated/i.test(msg);
      const err = (e instanceof Error ? e : new Error(msg)) as Error & { transient?: boolean };
      err.transient = e?.transient ?? transient;
      lastErr = err;
      if (!transient || attempt === retries) throw err;
      const wait = Math.min(20_000, 1500 * 2 ** (attempt - 1));
      o.log?.(`local endpoint error (${msg.slice(0, 120)}); retrying in ${Math.round(wait / 1000)}s (attempt ${attempt}/${retries})`);
      await sleep(wait);
    }
  }
  throw lastErr ?? new Error("Local OpenAI endpoint failed");
}
