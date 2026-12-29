import { scriptStage } from "../pipeline/script.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { renderStage } from "../pipeline/render.ts";
import { qaStage } from "../pipeline/qa.ts";
import { metaStage } from "../pipeline/meta.ts";
import { plan } from "./graph.ts";
import { lookStage, lookPath } from "../pipeline/look.ts";
import { graphicPath } from "../pipeline/graphics.ts";
import { loadReview, reviewStage } from "./review.ts";
import { existsSync, statSync } from "node:fs";
import { formatElapsed, log, readJson } from "../lib/util.ts";
import { effectiveVisualEngine, type Brief, type Project } from "../project.ts";
import type { Script } from "../types.ts";

/**
 * Bring the project up to date, doing only the work the graph says is needed.
 * On Standard/Delivery builds (unless `skipAutoReview`), auto-runs mode-aware script review
 * and unified look-review across ALL engines (`scenes`, `film`, and `images`).
 */
export async function build(pr: Project, o: { force?: boolean; noRender?: boolean; quality?: "draft" | "looks" | "delivery" } = {}): Promise<{ ok: boolean; ran: string[] }> {
  const tBuild = Date.now();
  const stageTimes: { stage: string; ms: number }[] = [];
  const time = async <T>(stage: string, fn: () => Promise<T> | T): Promise<T> => {
    const t0 = Date.now();
    try { return await fn(); } finally { stageTimes.push({ stage, ms: Date.now() - t0 }); }
  };
  const before = plan(pr);
  const brief = existsSync(pr.p("brief.json")) ? readJson<Brief>(pr.p("brief.json")) : null;
  const effectiveQuality = o.quality ?? brief?.renderQuality ?? (process.env.STUDIO_RENDER_QUALITY as "draft" | "looks" | "delivery" | undefined) ?? "looks";
  const isMock = pr.config.providers.llm === "mock" || process.env.STUDIO_LLM === "mock";
  const autoQa = !isMock && effectiveQuality !== "draft" && !pr.skipAutoReview && !brief?.skipAutoReview;

  await time("script", () => scriptStage(pr, false));
  if (autoQa) {
    const rv = loadReview(pr);
    if (!rv || !rv.fresh || o.force) {
      await time("review", async () => {
        try { await reviewStage(pr); } catch (e: any) { log.warn(`auto script review skipped (${String(e?.message ?? e).slice(0, 160)})`); }
      });
    }
  }
  await time("voice", () => voiceStage(pr, o.force));
  await time("visuals", () => visualsStage(pr, o.force));
  await time("compose", () => composeStage(pr, o.force));

  const engine = effectiveVisualEngine(pr);
  const lookPasses = Number(process.env.LOOK_MAX_PASSES ?? 1);
  const skipLookOnDisk = process.env.STUDIO_RENDER_ON_DISK === "1" && process.env.STUDIO_SKIP_LOOK_ON_DISK !== "0";
  // Diagram scenes: grade & ratchet-redraw weak scenes BEFORE rendering (skipped on thread-capped cPanel by default so Chrome runs once).
  if (engine === "scenes" && autoQa && !skipLookOnDisk) {
    const lp = lookPath(pr);
    const t = existsSync(lp) ? statSync(lp).mtimeMs : 0;
    const ids = readJson<Script>(pr.p("script.json")).scenes.map(s => s.id);
    if (o.force || ids.some(id => existsSync(graphicPath(pr, id)) && statSync(graphicPath(pr, id)).mtimeMs > t)) {
      await time("look", async () => {
        try {
          await lookStage(pr, lookPasses);
        } catch (e: any) {
          if (!/No AI that can look at images/i.test(String(e?.message ?? e))) log.warn(`look review skipped (${String(e?.message ?? e).slice(0, 160)})`);
        }
      });
    }
  }
  let ok = true;
  if (!o.noRender) {
    await time("render", () => renderStage(pr, o.force, { quality: effectiveQuality }));
    // Film & image modes: grade rendered shot frames right after render so QA reflects real pixels.
    if ((engine === "film" || engine === "images") && autoQa) {
      await time("look", async () => {
        try {
          await lookStage(pr, 1);
        } catch (e: any) {
          if (!/No AI that can look at images/i.test(String(e?.message ?? e))) log.warn(`look review skipped (${String(e?.message ?? e).slice(0, 160)})`);
        }
      });
    }
    ok = await time("qa", () => qaStage(pr, o.force));
    await time("meta", () => metaStage(pr, o.force));
  }
  log.info(`build timing summary (${formatElapsed(Date.now() - tBuild)} total): ${stageTimes.map(s => `${s.stage}=${formatElapsed(s.ms)}`).join(" · ")}`);
  return { ok, ran: before.stale };
}
