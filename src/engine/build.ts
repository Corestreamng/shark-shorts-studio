import { scriptStage } from "../pipeline/script.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { renderStage } from "../pipeline/render.ts";
import { qaStage } from "../pipeline/qa.ts";
import { metaStage } from "../pipeline/meta.ts";
import { plan } from "./graph.ts";
import { lookStage, lookPath } from "../pipeline/look.ts";
import { graphicPath, usesCodeGraphics } from "../pipeline/graphics.ts";
import { existsSync, statSync } from "node:fs";
import { readJson } from "../lib/util.ts";
import type { Script } from "../types.ts";
import type { Project } from "../project.ts";

/**
 * Bring the project up to date, doing only the work the graph says is needed.
 * Edit a single scene's narration and only that scene is re-voiced; edit nothing and nothing runs.
 */
export async function build(pr: Project, o: { force?: boolean; noRender?: boolean; quality?: "draft" | "looks" | "delivery" } = {}): Promise<{ ok: boolean; ran: string[] }> {
  const before = plan(pr);
  await scriptStage(pr, false);
  await voiceStage(pr, o.force);
  await visualsStage(pr, o.force);
  composeStage(pr, o.force);
  // Diagram styles: every scene's frames are reviewed (and weak scenes redrawn) whenever any diagram changed.
  if (usesCodeGraphics(pr) && pr.config.providers.llm !== "mock" && process.env.STUDIO_LLM !== "mock") {
    const lp = lookPath(pr);
    const t = existsSync(lp) ? statSync(lp).mtimeMs : 0;
    const ids = readJson<Script>(pr.p("script.json")).scenes.map(s => s.id);
    if (o.force || ids.some(id => existsSync(graphicPath(pr, id)) && statSync(graphicPath(pr, id)).mtimeMs > t)) {
      try {
        await lookStage(pr, 2);
      } catch (e: any) {
        if (!/No AI that can look at images/i.test(String(e?.message ?? e))) throw e;
      }
    }
  }
  let ok = true;
  if (!o.noRender) {
    await renderStage(pr, o.force, { quality: o.quality });
    ok = qaStage(pr, o.force);
    metaStage(pr, o.force);
  }
  return { ok, ran: before.stale };
}
