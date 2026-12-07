import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { ROOT, slugify, hasBin } from "../lib/util.ts";
import type { FormatConfig, Script } from "../types.ts";
import { extractJson } from "../pipeline/validate.ts";

export interface ScriptRequest { topic: string; format: FormatConfig; notes?: string; channelNiche: string }

/** "auto" = API key if present, else the logged-in Claude Code CLI, else the offline mock. */
export function resolveLlm(provider: string): string {
  if (provider !== "auto") return provider;
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (hasBin("claude")) return "claude-cli";
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return "gemini";
  if (hasBin("gemini")) return "gemini-cli";
  return "mock";
}

export async function generateScript(provider: string, req: ScriptRequest): Promise<unknown> {
  switch (resolveLlm(provider)) {
    case "anthropic": return anthropic(req);
    case "claude-cli": return claudeCli(req);
    case "gemini": return gemini(req);
    case "gemini-cli": return geminiCli(req);
    case "mock": return mock(req);
    default: throw new Error(`Unknown llm provider "${provider}" (auto | claude-cli | gemini | gemini-cli | anthropic | mock | manual)`);
  }
}

function systemPrompt(req: ScriptRequest) {
  const fmt = readFileSync(join(ROOT, "formats", req.format.id, "prompt.md"), "utf8");
  const schema = readFileSync(join(ROOT, "formats", "schema.md"), "utf8");
  return `${fmt}\n\nTarget length: ${req.format.targetSeconds[0]}-${req.format.targetSeconds[1]} seconds at ~2.7 words/second of narration.\n\n${schema}`;
}

/** Uses your logged-in Claude Code (no API key, billed to your Claude plan). */
async function claudeCli(req: ScriptRequest) {
  const user = `Topic: ${req.topic}\nChannel niche: ${req.channelNiche}\n${req.notes ? `Notes: ${req.notes}\n` : ""}Return ONLY the JSON script.`;
  const r = spawnSync("claude", ["-p", "--no-session-persistence", "--system-prompt", systemPrompt(req)],
    { input: user, encoding: "utf8", cwd: tmpdir(), maxBuffer: 16 * 1024 * 1024, timeout: 240_000 });
  if (r.status !== 0) throw new Error(`claude CLI failed (${r.status}): ${(r.stderr || r.stdout).slice(-400)}`);
  return extractJson(r.stdout);
}

/** Gemini CLI, headless. Free tier with a Google login. */
async function geminiCli(req: ScriptRequest) {
  const prompt = `${systemPrompt(req)}\n\n---\nTopic: ${req.topic}\nChannel niche: ${req.channelNiche}\n${req.notes ? `Notes: ${req.notes}\n` : ""}Return ONLY the JSON script.`;
  const r = spawnSync("gemini", ["-p", prompt], { encoding: "utf8", cwd: tmpdir(), maxBuffer: 16 * 1024 * 1024, timeout: 240_000 });
  if (r.status !== 0) throw new Error(`gemini CLI failed (${r.status}): ${(r.stderr || r.stdout).slice(-400)}`);
  return extractJson(r.stdout);
}

/** Gemini API (GEMINI_API_KEY from aistudio.google.com; has a free tier). */
async function gemini(req: ScriptRequest) {
  const key = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set.");
  const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt(req) }] },
      contents: [{ role: "user", parts: [{ text: `Topic: ${req.topic}\nChannel niche: ${req.channelNiche}\n${req.notes ? `Notes: ${req.notes}\n` : ""}Return the JSON script now.` }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const j = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = j.candidates?.[0]?.content?.parts?.map(p => p.text ?? "").join("") ?? "";
  if (!text) throw new Error("Gemini returned no text");
  return extractJson(text);
}

async function anthropic(req: ScriptRequest) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set (use provider \"manual\" to write script.json yourself).");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.SCRIPT_MODEL ?? "claude-sonnet-5-5",
      max_tokens: 4000,
      system: systemPrompt(req),
      messages: [{ role: "user", content: `Topic: ${req.topic}\nChannel niche: ${req.channelNiche}\n${req.notes ? `Notes: ${req.notes}\n` : ""}Return the JSON script now.` }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const body = await res.json() as { content: { type: string; text?: string }[] };
  const text = body.content.filter(b => b.type === "text").map(b => b.text).join("");
  return extractJson(text);
}

/** Offline deterministic script so the whole pipeline can be exercised without keys. Clearly marked [mock]. */
function mock(req: ScriptRequest): Script {
  const t = req.topic;
  const f = req.format.id;
  const motions = req.format.motionPool;
  const mk = (i: number, narration: string, prompt: string, onScreen?: string) => ({
    id: `s${i + 1}`, narration, onScreen,
    visual: { prompt, motion: motions[i % motions.length] as any },
  });
  const hook = f === "howto" ? `Stop doing ${t} the hard way.` : f === "mythic" ? `Nobody spoke of ${t} twice.` : `The day ${t} went wrong.`;
  const scenes = f === "howto"
    ? [
      mk(0, `${hook} Here is the fast way, in three steps.`, `Close-up, clean desk, ${t}`, "The fast way"),
      mk(1, "Step one: set up the one thing everyone skips, before you start.", "Top-down shot of a tidy workspace", "Step 1: Prep"),
      mk(2, "Step two: do the main action in a single pass, not five.", "Hands performing the main action, close-up", "Step 2: One pass"),
      mk(3, "Step three: check the result against a simple rule of thumb.", "Wide shot of finished result with a checkmark", "Step 3: Check"),
      mk(4, "That is the whole method. Now go compare it with your old way.", "Before/after split frame", "Try it"),
    ]
    : [
      mk(0, `${hook} It began at dusk.`, `Wide establishing shot, dusk, ${t}`),
      mk(1, "A traveler arrived carrying a lantern that burned without oil.", "Low angle of a traveler with a glowing lantern"),
      mk(2, "The villagers watched in silence and did not ask where it came from.", "Medium shot of silent villagers"),
      mk(3, "By morning the lantern was gone, and so was the road behind her.", "Empty road dissolving into mist"),
      mk(4, "They say the light still waits for someone to ask the right question.", "Close-up of a distant light in fog"),
    ];
  return {
    title: `[mock] ${t}`, format: f, hook, scenes,
    cta: f === "howto" ? "Which step do you skip?" : "Would you have asked?",
    styleBible: f === "howto" ? undefined : "Soft painterly look, deep blues and amber light, wide lens, gentle film grain.",
    realisticAI: req.format.requiresAIDisclosure,
  };
}

export function manualScriptPath(dir: string) { return join(dir, "script.json"); }
export function scriptExists(dir: string) { return existsSync(manualScriptPath(dir)); }
export { slugify };
