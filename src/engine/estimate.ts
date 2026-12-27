/** What a run would cost in paid API calls, so the user can confirm before money is spent. */
import { readJson } from "../lib/util.ts";
import { assetSource, plan, readScript } from "./graph.ts";
import { buildImagePrompt } from "../pipeline/prompts.ts";
import { effectiveVisualEngine, type Project } from "../project.ts";

export interface Estimate { paid: boolean; items: { label: string; count: number; detail: string }[]; prompts: { scene: string; prompt: string }[] }

export function estimate(pr: Project, stage: string, force = false): Estimate {
  const out: Estimate = { paid: false, items: [], prompts: [] };
  const script = readScript(pr);
  if (!script) return out;
  const p = plan(pr);
  const todo = (kind: string) => p.nodes.filter(n => n.kind === kind && (force || n.status === "stale" || n.status === "missing"));
  if (["build", "draft", "voice"].includes(stage) && pr.config.providers.tts === "elevenlabs") {
    const scenes = todo("voice").map(n => script.scenes.find(s => s.id === n.sceneId)!).filter(Boolean);
    if (scenes.length) out.items.push({ label: "ElevenLabs voice", count: scenes.length, detail: `${scenes.reduce((a, s) => a + s.narration.length, 0)} characters` });
  }
  if (["build", "draft", "visuals"].includes(stage) && pr.config.providers.image === "openai") {
    for (const n of todo("visual")) {
      if (assetSource(pr, n.sceneId!) === "upload") continue;
      out.prompts.push({ scene: n.sceneId!, prompt: buildImagePrompt(script, n.sceneId!, pr.style?.imagePrompt) });
    }
    if (out.prompts.length) out.items.push({ label: "OpenAI images", count: out.prompts.length, detail: "1024×1536 each" });
  }
  if (stage === "redraw" && pr.config.providers.image === "openai" && effectiveVisualEngine(pr) === "images") {
    out.items.push({ label: "OpenAI images", count: 1, detail: "1024×1536" });
  }
  out.paid = out.items.length > 0;
  return out;
}
export { readJson };
