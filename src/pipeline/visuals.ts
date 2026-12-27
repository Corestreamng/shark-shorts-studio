import { existsSync, rmSync, writeFileSync } from "node:fs";
import { ensureDir, log, readJson } from "../lib/util.ts";
import { generateImage, hasConfiguredImageGenerator } from "../providers/image.ts";
import { keepPrevious } from "../engine/pictures.ts";
import { QuotaError, isQuota } from "../providers/llm.ts";
import { assetFile, assetMetaPath, assetSource, isFresh, isPinnedAsset, nodeInputs, record } from "../engine/graph.ts";
import { buildVideoGuide, importProjectAssets, saveImagePrompts, saveVideoGuide, scanAssetsFolder } from "../engine/assets.ts";
import { buildImagePrompt } from "./prompts.ts";
import { generateGraphic, loadGraphic, usesCodeGraphics } from "./graphics.ts";
import { changeList, markNotesDone, withChanges } from "../engine/notes.ts";
import { filmHtmlPath, generateFilm, loadFilmMeta, usesFilmMode } from "./film.ts";
import { directStage, loadDirection } from "./direction.ts";
import { directPresenter, presenterFor } from "./presenters.ts";
import { effectiveVisualEngine, type Brief, type Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

/**
 * Per-scene pictures. Uploaded or folder-assigned files are PINNED: never overwritten or regenerated.
 * Generated files are rebuilt only when that scene's prompt, the style guide or the image provider changed.
 * Scenes marked `mediaKind: "video"` emit a guided video prompt (never calling a video-gen model).
 */
export async function visualsStage(pr: Project, force = false) {
  log.step("visuals");
  const script = readJson<Script>(pr.p("script.json"));
  const brief = existsSync(pr.p("brief.json")) ? readJson<Brief>(pr.p("brief.json")) : null;
  const assets = ensureDir(pr.p("assets"));
  // If a project media folder is linked and scenes aren't pinned yet, auto-import matching assets first.
  if (brief?.assetsDir && existsSync(brief.assetsDir)) {
    const unpinned = script.scenes.filter(sc => !isPinnedAsset(assetSource(pr, sc.id)));
    if (unpinned.length) {
      const scan = scanAssetsFolder(brief.assetsDir, brief.docsDir, { ...script, scenes: unpinned });
      if (scan.matches.length) {
        const n = importProjectAssets(pr, scan.matches.map(m => ({ sceneId: m.sceneId, file: m.file })));
        if (n) log.info(`imported ${n} matching file(s) from ${brief.assetsDir}`);
      }
    }
  }
  const provider = pr.config.providers.image;
  // Continuous template film mode: for any of the 132 upstream explainer-video `explainerExample` styles
  // generate ONE cohesive `video/film.html`. It covers scenes marked for a clip too. With a file of the user's own in it,
  // the video is drawn scene by scene instead (`effectiveVisualEngine` decides).
  if (usesFilmMode(pr)) {
    const timing = existsSync(pr.p("timing.json")) ? readJson<Timing>(pr.p("timing.json")) : null;
    const existingMeta = loadFilmMeta(pr);
    const inputsFresh = script.scenes.every(sc => isFresh(pr, `visual:${sc.id}`));
    const upToDate = !force && existsSync(filmHtmlPath(pr)) && existingMeta?.probeOk && inputsFresh && (existingMeta.provider !== "mock" || pr.config.providers.llm === "mock") && existingMeta.styleId === pr.style?.id && existingMeta.shots === script.scenes.length;
    if (upToDate) {
      log.ok(`continuous film up to date (${pr.style?.label}, ${existingMeta!.shots} beats)`);
    } else {
      await generateFilm(pr, script, timing);
    }
    for (const sc of script.scenes) {
      const id = `visual:${sc.id}`;
      record(pr, id, nodeInputs(pr, id));
    }
    return;
  }
  const span = log.span("visuals");
  let made = 0, kept = 0, pinned = 0, art = 0, guides = 0;
  const failed: string[] = [];
  let quota = "";
  const diagrams: (() => Promise<void>)[] = [];
  for (const sc of script.scenes) {
    const id = `visual:${sc.id}`;
    if (isPinnedAsset(assetSource(pr, sc.id))) { pinned++; continue; }
    // A scene with open comments is drawn again, as long as something here can draw it.
    const commented = changeList(pr, sc.id).ids.length > 0 && sc.visual.mediaKind !== "video" &&
      (effectiveVisualEngine(pr) === "scenes" || hasConfiguredImageGenerator(provider));
    if (!force && !commented && isFresh(pr, id)) { kept++; continue; }
    const inputs = nodeInputs(pr, id);
    keepPrevious(pr, sc.id);                        // so "Undo" can bring back what was there
    const old = assetFile(pr, sc.id);               // a previously *generated* file that is now outdated
    if (old) { rmSync(old); rmSync(assetMetaPath(pr, sc.id), { force: true }); }
    if (sc.visual.mediaKind === "video") {
      const guide = buildVideoGuide(sc, pr.style, pr.format);
      saveVideoGuide(pr, guide);
      guides++;
      log.info(`${sc.id}: needs a video clip — guided prompt saved`);
      record(pr, id, inputs);
      continue;
    }
    if (effectiveVisualEngine(pr) === "scenes") {
      diagrams.push(async () => {
        if (quota) { art++; failed.push(sc.id); return; }   // no point starting more once the quota is hit
        const t0 = Date.now();
        try {
          // generateGraphic only overwrites the file on success, so a failure keeps the previous diagram.
          const c = changeList(pr, sc.id);            // the user's open comments are applied whenever the scene is drawn again
          const g = await generateGraphic(pr, script, sc.id, c.ids.length ? { previous: loadGraphic(pr, sc.id), feedback: c.items } : {}); made++;
          markNotesDone(pr, sc.id, c.ids);
          log.info(`${sc.id}: animated diagram drawn in ${((Date.now() - t0) / 1000).toFixed(1)}s (${(g.notes ?? "").slice(0, 120)})`);
          record(pr, id, nodeInputs(pr, id));         // recompute after directStage / directPresenter wrote direction.json
        } catch (e: any) {
          art++; failed.push(sc.id);
          if (e instanceof QuotaError || isQuota(String(e?.message ?? ""))) { quota = e.message; return; }
          log.warn(`${sc.id} (${((Date.now() - t0) / 1000).toFixed(1)}s): ${e.message.slice(0, 300)}`);
        }
      });
      continue;
    }
    const aspect: "9:16" | "16:9" = pr.config.video.width > pr.config.video.height ? "16:9" : "9:16";
    const changes = changeList(pr, sc.id);
    const prompt = withChanges(buildImagePrompt(script, sc.id, pr.style?.imagePrompt, aspect), changes.items);
    const f = await generateImage(provider, prompt, `${assets}/${sc.id}`, { aspect });
    if (f) { markNotesDone(pr, sc.id, changes.ids); writeFileSync(assetMetaPath(pr, sc.id), JSON.stringify({ source: "generated", provider })); made++; log.info(`${sc.id}: generated`); }
    else art++;
    record(pr, id, inputs);
  }
  if (effectiveVisualEngine(pr) === "images" && art > 0) {
    const sheet = saveImagePrompts(pr, script);
    if (sheet) log.info(`no image AI configured — full-context copyable prompts saved to ${sheet}`);
  }
  if (diagrams.length && !loadDirection(pr)) { const d = await directStage(pr); log.info(`art direction: ${d.concept} (${d.mode}, ${d.fonts.value} / ${d.fonts.label}, motif ${d.motif})${d.repairs ? ` — contrast repairs: ${d.repairs.join("; ")}` : ""}`); }
  if (diagrams.length && presenterFor(pr)) { const b = await directPresenter(pr, script); log.info(`presenter: ${presenterFor(pr)!.def.label} on ${b.filter(x => x.pose !== "off").length}/${b.length} scenes (${b.map((x, i) => x.pose === "off" ? "" : `${script.scenes[i].id} ${x.pose}/${x.mood ?? "neutral"}`).filter(Boolean).join(", ")})`); }
  const concurrency = Number(process.env.GRAPHICS_CONCURRENCY ?? 6);
  if (diagrams.length) log.info(`drawing ${diagrams.length} scene diagram(s) with concurrency=${Math.min(concurrency, diagrams.length)}…`);
  await pool(diagrams, concurrency);
  span.end(`${made} drawn, ${kept} cached, ${failed.length} failed`);
  log.ok(`${made} generated, ${kept} unchanged, ${pinned} pinned (upload/folder), ${art} placeholder art${guides ? `, ${guides} video prompt(s)` : ""}`);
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
