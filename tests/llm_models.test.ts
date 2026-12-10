import test from "node:test";
import assert from "node:assert/strict";
import { activeModelOf, discoverProviderModels, isQuota, isTransient, listProviders } from "../src/providers/llm.ts";

test("activeModelOf and listProviders expose active and overridden models", () => {
  const prev = process.env.GEMINI_MODEL;
  try {
    delete process.env.GEMINI_MODEL;
    assert.deepEqual(activeModelOf("gemini"), { model: "gemini-flash-latest", isDefault: true, envKey: "GEMINI_MODEL" });
    process.env.GEMINI_MODEL = "gemini-2.5-pro";
    assert.deepEqual(activeModelOf("gemini"), { model: "gemini-2.5-pro", isDefault: false, envKey: "GEMINI_MODEL" });
    const gem = listProviders("gemini").find(p => p.id === "gemini");
    assert.equal(gem?.model, "gemini-2.5-pro");
    assert.equal(gem?.isDefault, false);
  } finally {
    if (prev === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prev;
  }
});

test("discoverProviderModels fetches Gemini, Anthropic, OpenAI/Ollama, and local sources", async () => {
  const realFetch = globalThis.fetch;
  const saved = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  };
  process.env.GEMINI_API_KEY = "gem-test";
  process.env.ANTHROPIC_API_KEY = "ant-test";
  process.env.OPENAI_BASE_URL = "http://localhost:11434/v1";
  process.env.OPENAI_MODEL = "llama3.2";
  delete process.env.GEMINI_MODEL;

  globalThis.fetch = (async (input: string | URL) => {
    const u = String(input);
    if (u.includes("generativelanguage.googleapis.com")) {
      return new Response(JSON.stringify({
        models: [
          { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/embedding-001", displayName: "Embedding", supportedGenerationMethods: ["embedContent"] },
        ],
      }), { status: 200 });
    }
    if (u.includes("api.anthropic.com/v1/models")) {
      return new Response(JSON.stringify({ data: [{ id: "claude-sonnet-4-20250514", display_name: "Claude Sonnet 4" }] }), { status: 200 });
    }
    if (u.includes("127.0.0.1:11434/api/tags")) {
      return new Response(JSON.stringify({ models: [{ name: "qwen2.5:14b" }, { name: "llama3.2" }] }), { status: 200 });
    }
    if (u.includes("localhost:11434/v1/models")) {
      return new Response(JSON.stringify({ data: [{ id: "llama3.2" }, { id: "qwen2.5:14b" }] }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  try {
    const out = await discoverProviderModels("gemini");
    assert.equal(out.active.provider, "gemini");
    assert.equal(out.active.model, "gemini-flash-latest");
    assert.equal(out.active.isDefault, true);

    const gemIds = out.providers.gemini.models.map(m => m.id);
    assert.ok(gemIds.includes("gemini-2.5-flash"));
    assert.ok(!gemIds.includes("embedding-001"), "non-generateContent models should be excluded");

    assert.ok(out.providers.anthropic.models.some(m => m.id === "claude-sonnet-4-20250514"));
    assert.ok(out.providers.openai.models.some(m => m.id === "qwen2.5:14b"));

    const ollama = out.localSources.find(s => s.id === "ollama");
    assert.ok(ollama?.reachable);
    assert.deepEqual(ollama?.models.map(m => m.id), ["qwen2.5:14b", "llama3.2"]);
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("isQuota matches Gemini RESOURCE_EXHAUSTED quota messages and skips transient retry", () => {
  const msg = 'Gemini API 429: {"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}';
  assert.equal(isQuota(msg), true);
  assert.equal(isTransient(msg), false);
});

test("research improvises via HTTP web search when provider web search fails with 429 quota", async () => {
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { registerProvider } = await import("../src/providers/llm.ts");
  const { research } = await import("../src/engine/evidence.ts");

  const dir = mkdtempSync(join(tmpdir(), "sss-webfallback-"));
  mkdirSync(join(dir, "config"), { recursive: true });
  writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "explainer", topic: "Octopus hearts" }));
  const realFetch = globalThis.fetch;

  registerProvider({
    id: "webfallbackfake",
    label: "Web Fallback Fake",
    web: true,
    available: () => true,
    async complete(req) {
      if (req.web) throw new Error("quota exceeded on native search");
      if (req.user.includes("PAGE EXCERPT")) {
        return JSON.stringify({ results: [{ index: 0, supports: true, quote: "Octopuses have three hearts that pump blood." }] });
      }
      return JSON.stringify({
        facts: [{
          fact: "Octopuses have three hearts that pump blue blood.",
          url: "https://en.wikipedia.org/wiki/Octopus",
          quote: "Octopuses have three hearts that pump blood.",
        }],
      });
    },
  });

  globalThis.fetch = (async (input: string | URL) => {
    const u = String(input);
    if (u.includes("en.wikipedia.org/w/api.php")) {
      return new Response(JSON.stringify({ query: { search: [{ title: "Octopus", snippet: "Octopuses have three hearts" }] } }), { status: 200 });
    }
    if (u.includes("en.wikipedia.org/api/rest_v1/page/summary")) {
      return new Response(JSON.stringify({
        extract: "Octopuses have three hearts that pump blood.",
        content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Octopus" } },
      }), { status: 200 });
    }
    if (u.includes("en.wikipedia.org/wiki/Octopus")) {
      return new Response("<html><body><p>Octopuses have three hearts that pump blood around their body.</p></body></html>", { status: 200 });
    }
    return new Response("", { status: 404 });
  }) as typeof fetch;

  try {
    const pr = {
      dir,
      format: { id: "explainer", label: "Explainer", factual: true },
      config: { providers: { llm: "webfallbackfake", tts: "silent", image: "placeholder" }, channel: { niche: "science" } },
      p: (...parts: string[]) => join(dir, ...parts),
    } as any;
    const ev = await research(pr, [], 4);
    assert.equal(ev.length, 1);
    assert.equal(ev[0].url, "https://en.wikipedia.org/wiki/Octopus");
  } finally {
    globalThis.fetch = realFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});
