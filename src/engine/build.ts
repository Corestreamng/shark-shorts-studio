import { scriptStage } from "../pipeline/script.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { renderStage } from "../pipeline/render.ts";
import { qaStage } from "../pipeline/qa.ts";
import { metaStage } from "../pipeline/meta.ts";
import { plan } from "./graph.ts";
import type { Project } from "../project.ts";

/**
 * Bring the project up to date, doing only the work the graph says is needed.
 * Edit a single scene's narration and only that scene is re-voiced; edit nothing and nothing runs.
 */
export async function build(pr: Project, o: { force?: boolean; noRender?: boolean } = {}): Promise<{ ok: boolean; ran: string[] }> {
  const before = plan(pr);
  await scriptStage(pr, false);
  await voiceStage(pr, o.force);
  await visualsStage(pr, o.force);
  composeStage(pr, o.force);
  let ok = true;
  if (!o.noRender) {
    renderStage(pr, o.force);
    ok = qaStage(pr, o.force);
    metaStage(pr, o.force);
  }
  return { ok, ran: before.stale };
}
