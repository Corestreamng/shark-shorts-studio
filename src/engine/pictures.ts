/**
 * Working on one scene's picture: what it is, the full prompt for it, redraw it with comments, undo the last change,
 * and a quick still so the change can be seen without making the video.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { log, readJson, round, run, runAsync } from "../lib/util.ts";
import { hyperframesCmd } from "../lib/paths.ts";
import { generateImage, hasConfiguredImageGenerator } from "../providers/image.ts";
import { effectiveVisualEngine, type Brief, type Project } from "../project.ts";
import { buildSceneImagePromptPacket, buildVideoGuide } from "./assets.ts";
import { assetFile, assetMetaPath, assetSource, isPinnedAsset, nodeInputs, plan, readScript, record } from "./graph.ts";
import { changeList, markNotesDone, notesFor, withChanges, type PictureNote } from "./notes.ts";
import { buildImagePrompt } from "../pipeline/prompts.ts";
import { generateGraphic, graphicPath, graphicPrompt, loadGraphic } from "../pipeline/graphics.ts";
import { directStage, loadDirection } from "../pipeline/direction.ts";
import { composeStage } from "../pipeline/compose.ts";
import { buildFilmData, filmHtmlPath, refreshFilmTiming } from "../pipeline/film.ts";
import { ensureExplainerRepo, stageSceneHtml } from "../explainer/repo.ts";
import { capturePoster } from "../explainer/runtime.ts";
import { parseSnapshot } from "../pipeline/look.ts";
import type { Script, Timing } from "../types.ts";

const scriptOf = (pr: Project): Script => {
  const s = readScript(pr);
  if (!s) throw new Error("Write the script first.");
  return s;
};
const sceneOf = (script: Script, sid: string) => {
  const sc = script.scenes.find(s => s.id === sid);
  if (!sc) throw new Error(`No scene ${sid}.`);
  return sc;
};

/** A look that is one continuous film has no separate picture per scene. */
const isFilm = (pr: Project) => effectiveVisualEngine(pr) === "film";

// ---------- previews

export const stillPath = (pr: Project, sid: string) => pr.p("out", "stills", `${sid}.jpg`);
const framePath = (pr: Project, sid: string) => pr.p("out", "frames", `${sid}.jpg`);
const mtime = (f: string) => (existsSync(f) ? statSync(f).mtimeMs : 0);

/** The newest picture we have of how this scene looks in the video: a quick still, or a frame of the last render. */
export function previewPath(pr: Project, sid: string): string | null {
  const best = [stillPath(pr, sid), framePath(pr, sid)].filter(existsSync).sort((a, b) => mtime(b) - mtime(a))[0];
  return best ?? null;
}

/**
 * Snapshot the middle of each listed scene. Needs the voice (for timing), so before that it does nothing.
 * Best effort: a failure is a warning, never a failed job, because the picture itself is already saved.
 */
export async function captureStills(pr: Project, ids?: string[]): Promise<number> {
  const script = scriptOf(pr);
  const tj = pr.p("timing.json"), hf = hyperframesCmd();
  if (!existsSync(tj) || !existsSync(pr.p("audio", "mix.m4a"))) return 0;
  if (isFilm(pr)) return captureFilmStills(pr, script, readJson<Timing>(tj), ids);
  if (!hf) return 0;
  const timing = readJson<Timing>(tj);
  if (timing.scenes.length !== script.scenes.length) return 0;
  const want = (ids ?? script.scenes.map(s => s.id))
    .filter(id => loadGraphic(pr, id) || assetFile(pr, id))
    .filter(id => ids || mtime(previewPath(pr, id) ?? "") < Math.max(mtime(graphicPath(pr, id)), mtime(assetFile(pr, id) ?? "")));
  if (!want.length) return 0;
  const raw = pr.p("out", "stills", "raw");
  try {
    composeStage(pr, true);
    const at = want.map(id => {
      const t = timing.scenes[script.scenes.findIndex(s => s.id === id)];
      return round(Math.min(t.start + t.duration * 0.6, timing.total - 0.05));
    });
    rmSync(raw, { recursive: true, force: true });
    mkdirSync(raw, { recursive: true });
    const r = await runAsync(hf[0], [...hf[1], "snapshot", ".", "--at", at.join(","), "--no-end", "--json", "-o", raw], { cwd: pr.p("video"), timeout: 600_000 });
    const { frames } = parseSnapshot(r.stdout, r.stderr, r.status ?? null);
    let n = 0;
    want.forEach((id, k) => {
      const f = frames.length === want.length ? frames[k] : frames.find(x => Math.abs(x.time - at[k]) < 0.12);
      if (!f) return;
      run("ffmpeg", ["-v", "error", "-y", "-i", f.path, "-vf", "scale=540:-1", "-q:v", "4", stillPath(pr, id)]);
      n++;
    });
    return n;
  } catch (e: any) {
    log.warn(`preview picture not made (${String(e?.message ?? e).slice(0, 200)}); it will appear when you make the video`);
    return 0;
  } finally {
    rmSync(raw, { recursive: true, force: true });
  }
}

/** A continuous film has no picture per scene, so take a frame of the film in the middle of each one. */
async function captureFilmStills(pr: Project, script: Script, timing: Timing, ids?: string[]): Promise<number> {
  const film = filmHtmlPath(pr);
  if (!existsSync(film) || timing.scenes.length !== script.scenes.length) return 0;
  const drawn = mtime(film);
  const want = (ids ?? script.scenes.map(s => s.id)).filter(id => ids || mtime(previewPath(pr, id) ?? "") < drawn);
  if (!want.length) return 0;
  const raw = pr.p("out", "stills", "raw");
  let n = 0;
  try {
    mkdirSync(raw, { recursive: true });
    refreshFilmTiming(pr);
    const data = buildFilmData(pr, script, timing);
    const root = await ensureExplainerRepo();
    const staged = stageSceneHtml(root, `stills-${pr.slug}`, readFileSync(film, "utf8"));
    for (const id of want) {
      const t = timing.scenes[script.scenes.findIndex(s => s.id === id)];
      const png = join(raw, `${id}.png`);
      await capturePoster({ root, targetAbs: staged.absPath, aspect: data.aspect, time: Math.max(0.05, Math.min(t.start + t.duration * 0.6, data.duration - 0.05)), outPng: png, scale: 0.5, timeoutMs: 180_000 });
      run("ffmpeg", ["-v", "error", "-y", "-i", png, "-vf", "scale=540:-1", "-q:v", "4", stillPath(pr, id)]);
      n++;
    }
  } catch (e: any) {
    log.warn(`preview picture not made (${String(e?.message ?? e).slice(0, 200)}); it will appear when you make the video`);
  } finally {
    rmSync(raw, { recursive: true, force: true });
  }
  return n;
}

// ---------- one level of undo

const backupDir = (pr: Project, sid: string) => pr.p("assets", "previous", sid);
/** The files that decide what a scene shows. */
function sceneFiles(pr: Project, sid: string): string[] {
  return [assetFile(pr, sid), assetMetaPath(pr, sid), graphicPath(pr, sid)].filter((f): f is string => !!f && existsSync(f));
}
export const canUndo = (pr: Project, sid: string) => existsSync(backupDir(pr, sid)) && readdirSync(backupDir(pr, sid)).length > 0;

/** Call before replacing or removing a scene's picture, so "Undo" can bring it back. */
export function keepPrevious(pr: Project, sid: string) {
  const files = sceneFiles(pr, sid);
  if (!files.length) return;
  rmSync(backupDir(pr, sid), { recursive: true, force: true });
  mkdirSync(backupDir(pr, sid), { recursive: true });
  for (const f of files) copyFileSync(f, join(backupDir(pr, sid), basename(f)));
}

/** Swap the current picture with the one before it (so undo can itself be undone). */
export function undoPicture(pr: Project, sid: string) {
  if (!canUndo(pr, sid)) throw new Error("There is no earlier version of this picture.");
  const hold = pr.p("assets", "previous", `${sid}.swap`);
  rmSync(hold, { recursive: true, force: true });
  renameSync(backupDir(pr, sid), hold);
  const current = sceneFiles(pr, sid);
  keepPrevious(pr, sid);
  for (const f of current) rmSync(f, { force: true });
  for (const f of readdirSync(hold)) copyFileSync(join(hold, f), pr.p("assets", f));
  rmSync(hold, { recursive: true, force: true });
  rmSync(stillPath(pr, sid), { force: true });
  record(pr, `visual:${sid}`, nodeInputs(pr, `visual:${sid}`));
}

// ---------- redraw

export interface RedrawOptions { instruction?: string; fresh?: boolean }

/**
 * Draw one scene again. Open comments and the instruction are applied to the current drawing; `fresh` starts over.
 * A drawn or generated picture replaces the user's own file only when they ask to redraw that scene, and undo restores it.
 */
export async function redrawScene(pr: Project, sid: string, o: RedrawOptions = {}) {
  const script = scriptOf(pr);
  const sc = sceneOf(script, sid);
  if (isFilm(pr)) throw new Error("This look is one continuous film, so scenes can't be redrawn one at a time. Pick another look, or upload your own picture for this scene.");
  if (sc.visual.mediaKind === "video") throw new Error("This scene needs a video clip, which the app can't draw. Copy the prompt, make the clip, and upload it.");
  const open = changeList(pr, sid);
  const extra = o.instruction?.trim();
  const changes = [...open.items, ...(extra ? [`the video's maker asks: ${extra}`] : [])];
  const mine = isPinnedAsset(assetSource(pr, sid));
  log.step(`redraw ${sid}${changes.length ? ` (${changes.length} change${changes.length === 1 ? "" : "s"})` : ""}`);

  if (effectiveVisualEngine(pr) !== "images") {
    if (!loadDirection(pr)) await directStage(pr);
    const previous = o.fresh || mine ? null : loadGraphic(pr, sid);
    keepPrevious(pr, sid);
    await generateGraphic(pr, script, sid, { previous, feedback: changes });
    if (mine || assetFile(pr, sid)) { const f = assetFile(pr, sid); if (f) rmSync(f); rmSync(assetMetaPath(pr, sid), { force: true }); }
  } else {
    const aspect: "9:16" | "16:9" = pr.config.video.width > pr.config.video.height ? "16:9" : "9:16";
    const provider = pr.config.providers.image;
    mkdirSync(pr.p("assets"), { recursive: true });
    const made = await generateImage(provider, withChanges(buildImagePrompt(script, sid, pr.style?.imagePrompt, aspect), changes), pr.p("assets", `${sid}.new`), { aspect });
    if (!made) throw new Error("No image AI is connected. Copy the prompt, make the picture in any image tool, and upload it here.");
    keepPrevious(pr, sid);
    const old = assetFile(pr, sid);
    if (old) rmSync(old);
    renameSync(made, pr.p("assets", `${sid}${extname(made)}`));
    writeFileSync(assetMetaPath(pr, sid), JSON.stringify({ source: "generated", provider }));
  }
  record(pr, `visual:${sid}`, nodeInputs(pr, `visual:${sid}`));
  markNotesDone(pr, sid, open.ids);
  rmSync(stillPath(pr, sid), { force: true });
  log.ok(`${sid}: new picture ready`);
  await captureStills(pr, [sid]);
}

// ---------- prompts

export interface PicturePrompts {
  /** Full-context prompt for any image or video AI. */
  picture: string;
  /** For changing a file the user already has: attach it, then paste this. Present when there are open comments. */
  edit?: string;
  /** For code-drawn looks: everything the drawing AI is told. */
  drawing?: string;
  tip: string;
}

export function picturePrompts(pr: Project, sid: string): PicturePrompts {
  const script = scriptOf(pr);
  const sc = sceneOf(script, sid);
  const brief = existsSync(pr.p("brief.json")) ? readJson<Brief>(pr.p("brief.json")) : { format: pr.format.id, topic: script.title };
  const i = script.scenes.findIndex(s => s.id === sid);
  const packet = buildSceneImagePromptPacket(pr, script, i, `${brief.topic ?? ""} ${brief.notes ?? ""}`);
  const changes = changeList(pr, sid);
  let base = packet.prompt;
  if (sc.visual.mediaKind === "video") {
    const guide = buildVideoGuide(sc, pr.style, pr.format);
    const context = packet.prompt.split("\n\n").slice(1).join("\n\n");
    base = `Make ONE ${guide.durationSeconds}-second ${guide.aspect} video clip for Scene ${i + 1} of ${script.scenes.length} ("${sid}") of "${script.title}".\n\nSHOT: ${guide.prompt}\nCamera: ${guide.camera}\n\n${context}`;
  }
  const edit = changes.items.length
    ? `The attached picture is Scene ${i + 1} of "${script.title}". Change only what is listed below and keep the style, palette, framing and characters exactly as they are.\n${changes.items.map(c => `- ${c.replace("the video's maker asks: ", "")}`).join("\n")}`
    : undefined;
  let drawing: string | undefined;
  if (effectiveVisualEngine(pr) === "scenes") {
    const p = graphicPrompt(pr, script, sid, { previous: loadGraphic(pr, sid), feedback: changes.items });
    drawing = `${p.system}\n\n---\n\n${p.user}`;
  }
  return { picture: withChanges(base, changes.items), edit, drawing, tip: packet.anchorHint };
}

// ---------- what the app shows

export interface SceneArt {
  kind: "upload" | "folder" | "generated" | "drawn" | "none";
  notes: PictureNote[];
  canUndo: boolean;
  /** The scene changed since this picture was made. */
  outdated: boolean;
  preview: boolean;
  /** The preview was taken before the last change to the picture. */
  previewOld: boolean;
}

export function picturesView(pr: Project, script: Script | null) {
  const engine = effectiveVisualEngine(pr);
  const scenes: Record<string, SceneArt> = {};
  if (!script) return { engine, film: false, filmReady: false, imageAI: false, scenes };
  const stale = new Set(plan(pr).nodes.filter(n => n.kind === "visual" && n.status === "stale").map(n => n.sceneId!));
  for (const sc of script.scenes) {
    const f = assetFile(pr, sc.id);
    const g = !f && existsSync(graphicPath(pr, sc.id));
    const kind: SceneArt["kind"] = f ? (assetSource(pr, sc.id) as SceneArt["kind"]) : g && engine !== "images" ? "drawn" : "none";
    const preview = previewPath(pr, sc.id);
    const changed = f ? mtime(f) : g ? mtime(graphicPath(pr, sc.id)) : 0;
    scenes[sc.id] = {
      kind,
      notes: notesFor(pr, sc.id),
      canUndo: canUndo(pr, sc.id),
      outdated: kind !== "none" && stale.has(sc.id),
      preview: !!preview,
      previewOld: !!preview && changed > mtime(preview),
    };
  }
  return { engine, film: isFilm(pr), filmReady: existsSync(filmHtmlPath(pr)) && !stale.size, imageAI: hasConfiguredImageGenerator(pr.config.providers.image), scenes };
}
