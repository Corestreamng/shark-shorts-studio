import { existsSync, rmSync, writeFileSync } from "node:fs";
import { ensureDir, log, readJson } from "../lib/util.ts";
import { generateImage } from "../providers/image.ts";
import { assetFile, assetMetaPath, assetSource, isFresh, nodeInputs, record } from "../engine/graph.ts";
import { buildImagePrompt } from "./prompts.ts";
import { generateGraphic, usesCodeGraphics } from "./graphics.ts";
import { directStage, loadDirection } from "./direction.ts";
import { directPresenter, presenterFor } from "./presenters.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

/**
 * Per-scene pictures. Uploaded files are PINNED: never overwritten or regenerated.
 * Generated files are rebuilt only when that scene's prompt, the style guide or the image provider changed.
 */
export async function visualsStage(pr: Project, force = false) {
  log.step("visuals");
  const script = readJson<Script>(pr.p("script.json"));
  const assets = ensureDir(pr.p("assets"));
  const provider = pr.config.providers.image;
  let made = 0, kept = 0, pinned = 0, art = 0;
  const failed: string[] = [];
  let quota = "";
  const diagrams: (() => Promise<void>)[] = [];
  for (const sc of script.scenes) {
    const id = `visual:${sc.id}`;
    if (assetSource(pr, sc.id) === "upload") { pinned++; continue; }
    if (!force && isFresh(pr, id)) { kept++; continue; }
    const inputs = nodeInputs(pr, id);
    const old = assetFile(pr, sc.id);               // a previously *generated* file that is now outdated
    if (old) { rmSync(old); rmSync(assetMetaPath(pr, sc.id), { force: true }); }
    if (usesCodeGraphics(pr)) {
      diagrams.push(async () => {
        if (quota) { art++; failed.push(sc.id); return; }   // no point starting more once the quota is hit
        try {
          // generateGraphic only overwrites the file on success, so a failure keeps the previous diagram.
          const g = await generateGraphic(pr, script, sc.id); made++;
          log.info(`${sc.id}: animated diagram drawn (${(g.notes ?? "").slice(0, 140)})`);
          record(pr, id, inputs);                   // only a real diagram makes the node fresh, so failures retry next run
        } catch (e: any) {
          art++; failed.push(sc.id);
          if (/usage limit/i.test(e.message)) { quota = e.message; return; }
          log.warn(`${sc.id}: ${e.message.slice(0, 300)}`);
        }
      });
      continue;
    }
    const prompt = buildImagePrompt(script, sc.id, pr.style?.imagePrompt);
    const f = await generateImage(provider, prompt, `${assets}/${sc.id}`);
    if (f) { writeFileSync(assetMetaPath(pr, sc.id), JSON.stringify({ source: "generated", provider })); made++; log.info(`${sc.id}: generated`); }
    else art++;
    record(pr, id, inputs);
  }
  if (diagrams.length && !loadDirection(pr)) { const d = await directStage(pr); log.info(`art direction: ${d.concept} (${d.mode}, ${d.fonts.value} / ${d.fonts.label}, motif ${d.motif})${d.repairs ? ` — contrast repairs: ${d.repairs.join("; ")}` : ""}`); }
  if (diagrams.length && presenterFor(pr)) { const b = await directPresenter(pr, script); log.info(`presenter: ${presenterFor(pr)!.def.label} on ${b.filter(x => x.pose !== "off").length}/${b.length} scenes (${b.map((x, i) => x.pose === "off" ? "" : `${script.scenes[i].id} ${x.pose}/${x.mood ?? "neutral"}`).filter(Boolean).join(", ")})`); }
  await pool(diagrams, Number(process.env.GRAPHICS_CONCURRENCY ?? 4));
  log.ok(`${made} generated, ${kept} unchanged, ${pinned} uploaded (pinned), ${art} placeholder art`);
  if (quota) throw new Error(`${quota} ${failed.length} diagram(s) still to draw: ${failed.join(", ")}.`);
  if (failed.length) throw new Error(`${failed.length} diagram(s) could not be drawn (${failed.join(", ")}); run again to retry just those.`);
}

/** Run tasks with at most n in flight. */
async function pool(tasks: (() => Promise<void>)[], n: number) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, tasks.length)) }, async () => {
    while (next < tasks.length) await tasks[next++]();
  }));
}
export { existsSync };
