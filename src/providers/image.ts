import { existsSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Find a user-supplied or previously generated asset for a scene: assets/<sceneId>.(png|jpg|jpeg|webp|gif|mp4|mov|webm) */
export function findAsset(assetsDir: string, sceneId: string): string | null {
  if (!existsSync(assetsDir)) return null;
  const hit = readdirSync(assetsDir).find(f => new RegExp(`^${sceneId}\\.(png|jpe?g|webp|gif|mp4|mov|webm)$`, "i").test(f));
  return hit ? join(assetsDir, hit) : null;
}

export async function generateImage(provider: string, prompt: string, outBase: string): Promise<string | null> {
  switch (provider) {
    case "placeholder": return null; // compose renders generated art
    case "openai": return openai(prompt, outBase);
    default: throw new Error(`Unknown image provider "${provider}" (placeholder | openai). Video-generation models are not used — drop images, GIFs, or clips into assets/<sceneId>.png|gif|mp4.`);
  }
}

async function openai(prompt: string, outBase: string): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set.");
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.IMAGE_MODEL ?? "gpt-image-1", prompt, size: "1024x1536", n: 1 }),
  });
  if (!res.ok) throw new Error(`OpenAI images ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json() as { data: { b64_json?: string }[] };
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI returned no image data");
  const file = outBase + ".png";
  writeFileSync(file, Buffer.from(b64, "base64"));
  return file;
}
