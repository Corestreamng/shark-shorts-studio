import { existsSync, rmSync, writeFileSync } from "node:fs";
import { ensureDir, log, readJson } from "../lib/util.ts";
import { generateImage } from "../providers/image.ts";
import { assetFile, assetMetaPath, assetSource, isFresh, nodeInputs, record } from "../engine/graph.ts";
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
  for (const sc of script.scenes) {
    const id = `visual:${sc.id}`;
    if (assetSource(pr, sc.id) === "upload") { pinned++; continue; }
    if (!force && isFresh(pr, id)) { kept++; continue; }
    const inputs = nodeInputs(pr, id);
    const old = assetFile(pr, sc.id);               // a previously *generated* file that is now outdated
    if (old) { rmSync(old); rmSync(assetMetaPath(pr, sc.id), { force: true }); }
    const prompt = [script.styleBible, sc.visual.prompt, "vertical 9:16 composition, no text, no watermark"].filter(Boolean).join(". ");
    const f = await generateImage(provider, prompt, `${assets}/${sc.id}`);
    if (f) { writeFileSync(assetMetaPath(pr, sc.id), JSON.stringify({ source: "generated", provider })); made++; log.info(`${sc.id}: generated`); }
    else art++;
    record(pr, id, inputs);
  }
  log.ok(`${made} generated, ${kept} unchanged, ${pinned} uploaded (pinned), ${art} placeholder art`);
}
export { existsSync };
