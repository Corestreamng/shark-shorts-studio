import { ensureDir, log, readJson } from "../lib/util.ts";
import { findAsset, generateImage } from "../providers/image.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export async function visualsStage(pr: Project, force = false) {
  log.step("visuals");
  const script = readJson<Script>(pr.p("script.json"));
  const assets = ensureDir(pr.p("assets"));
  const provider = pr.config.providers.image;
  let made = 0, found = 0, art = 0;
  for (const sc of script.scenes) {
    if (findAsset(assets, sc.id) && !force) { found++; continue; }
    const prompt = [script.styleBible, sc.visual.prompt, "vertical 9:16 composition, no text, no watermark"].filter(Boolean).join(". ");
    const f = await generateImage(provider, prompt, `${assets}/${sc.id}`);
    if (f) { made++; log.info(`${sc.id}: generated`); } else art++;
  }
  log.ok(`${found} supplied, ${made} generated, ${art} placeholder art${art ? ` (drop assets/<sceneId>.png|mp4 into ${assets} to replace)` : ""}`);
}
