import { existsSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { geminiBase, recordUsage } from "./llm.ts";

/** Find a user-supplied or previously generated asset for a scene: assets/<sceneId>.(png|jpg|jpeg|webp|gif|mp4|mov|webm) */
export function findAsset(assetsDir: string, sceneId: string): string | null {
  if (!existsSync(assetsDir)) return null;
  const hit = readdirSync(assetsDir).find(f => new RegExp(`^${sceneId}\\.(png|jpe?g|webp|gif|mp4|mov|webm)$`, "i").test(f));
  return hit ? join(assetsDir, hit) : null;
}

export interface ImageGenOptions {
  aspect?: "9:16" | "16:9";
}

export interface VideoProvider {
  id: string;
  label: string;
  available(): boolean;
  generate(prompt: string, outMp4: string, opts?: { durationSeconds?: number; aspect?: "9:16" | "16:9" }): Promise<string>;
}

const videoRegistry = new Map<string, VideoProvider>();
export function registerVideoProvider(p: VideoProvider) { videoRegistry.set(p.id, p); }
export function videoProviderStatus() {
  const configured = (process.env.VIDEO_PROVIDER ?? "off").trim().toLowerCase() || "off";
  const p = videoRegistry.get(configured);
  return {
    id: configured,
    enabled: configured !== "off" && !!p?.available(),
    label: p?.label ?? (configured === "off" ? "Static images only (off)" : configured),
  };
}

/** Built-in pluggable video-model slot for Google Veo (stays OFF / static unless VIDEO_PROVIDER=veo + key are set). */
registerVideoProvider({
  id: "veo",
  label: "Google Veo (opt-in video model)",
  available: () => (process.env.VIDEO_PROVIDER ?? "off").trim().toLowerCase() === "veo" && !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
  async generate(_prompt, _outMp4) {
    throw new Error("Veo video generation is not activated in static mode. Keep VIDEO_PROVIDER=off for static images + copyable prompts, or wire your Veo polling endpoint here.");
  },
});

/** Whether ANY static image generator (OpenAI or Gemini image-capable LLM/API) is currently configured. */
export function hasConfiguredImageGenerator(providerSetting = "auto"): boolean {
  if (providerSetting === "placeholder") return false;
  if (providerSetting === "openai") return !!process.env.OPENAI_API_KEY;
  if (providerSetting === "gemini") return !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  return !!process.env.OPENAI_API_KEY || !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
}

/** Optional pluggable hook for future connected video models (e.g. Veo). Returns null when static mode is active. */
export async function generateSceneVideo(prompt: string, outMp4: string, opts?: { durationSeconds?: number; aspect?: "9:16" | "16:9" }): Promise<string | null> {
  const st = videoProviderStatus();
  if (!st.enabled) return null;
  const p = videoRegistry.get(st.id);
  if (!p) return null;
  return p.generate(prompt, outMp4, opts);
}

/**
 * Generate a static scene image (or return null for placeholder + copyable prompt workflow).
 * Providers:
 *   - "placeholder": static fallback + copyable context-aware prompt packet
 *   - "openai": dedicated OpenAI images API (gpt-image-1)
 *   - "gemini": connected Gemini multimodal/image generation API
 *   - "auto": improvise with any configured image-capable LLM/API (openai -> gemini -> null placeholder)
 */
export async function generateImage(provider: string, prompt: string, outBase: string, opts: ImageGenOptions = {}): Promise<string | null> {
  switch (provider) {
    case "placeholder": return null;
    case "openai": return openai(prompt, outBase, opts);
    case "gemini": return gemini(prompt, outBase, opts);
    case "auto": {
      if (process.env.OPENAI_API_KEY) return openai(prompt, outBase, opts);
      if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return gemini(prompt, outBase, opts);
      return null;
    }
    default:
      throw new Error(`Unknown image provider "${provider}" (placeholder | auto | openai | gemini). Video-generation models are not used — drop images, GIFs, or clips into assets/<sceneId>.png|gif|mp4.`);
  }
}

async function openai(prompt: string, outBase: string, opts: ImageGenOptions = {}): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set.");
  const size = opts.aspect === "16:9" ? "1536x1024" : "1024x1536";
  const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/images/generations`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.IMAGE_MODEL ?? "gpt-image-1", prompt, size, n: 1 }),
  });
  if (!res.ok) throw new Error(`OpenAI images ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json() as { data: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
  recordUsage("openai", process.env.IMAGE_MODEL ?? "gpt-image-1", j.usage?.input_tokens, j.usage?.output_tokens);
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI returned no image data");
  const file = outBase + ".png";
  writeFileSync(file, Buffer.from(b64, "base64"));
  return file;
}

async function gemini(prompt: string, outBase: string, opts: ImageGenOptions = {}): Promise<string> {
  const key = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY (or GOOGLE_API_KEY) is not set.");
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-2.5-flash-image";
  const aspectNote = opts.aspect === "16:9" ? "Landscape 16:9 widescreen composition." : "Vertical 9:16 portrait composition.";
  const res = await fetch(`${geminiBase()}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `${aspectNote}\n${prompt}` }] }],
      generationConfig: { responseModalities: ["IMAGE"] },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Gemini image ${res.status} (${model}): ${(await res.text()).slice(0, 300)}`);
  const j = await res.json() as { candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string }; inline_data?: { data?: string; mime_type?: string } }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
  recordUsage("gemini", model, j.usageMetadata?.promptTokenCount, j.usageMetadata?.candidatesTokenCount);
  const parts = j.candidates?.[0]?.content?.parts ?? [];
  const img = parts.find(p => p.inlineData?.data || p.inline_data?.data);
  const data = img?.inlineData?.data ?? img?.inline_data?.data;
  const mime = img?.inlineData?.mimeType ?? img?.inline_data?.mime_type ?? "image/png";
  if (!data) throw new Error(`Gemini image model (${model}) returned no image data`);
  const ext = mime.includes("jpeg") ? ".jpg" : mime.includes("webp") ? ".webp" : ".png";
  const file = outBase + ext;
  writeFileSync(file, Buffer.from(data, "base64"));
  return file;
}
