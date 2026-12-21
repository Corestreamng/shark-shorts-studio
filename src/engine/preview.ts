/**
 * Try-before-you-commit previews: a still of your first scene in a chosen look, or a short low-quality draft of the
 * start of the video. They are built in an isolated scratch copy, so the real project (its files, its build record,
 * its costs) is never touched. Results are cached by content: asking again for the same thing is instant.
 *
 *   look   scene 1 in the chosen look, as one picture (silent, so it is quick)
 *   draft  the first few scenes with the real voice, at phone-preview size and draft quality
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { openProject, projectFrom } from "../project.ts";
import { hyperframesCmd } from "../lib/paths.ts";
import { WORK, readJson, run, writeJson } from "../lib/util.ts";
import { hashOf } from "./hash.ts";
import { readScript, voiceEngine } from "./graph.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { ensureHyperframesEnv, renderStage } from "../pipeline/render.ts";
import { buildFilmData, filmHtmlPath, refreshFilmTiming, usesFilmMode } from "../pipeline/film.ts";
import { ensureExplainerRepo, stageSceneHtml } from "../explainer/repo.ts";
import { capturePoster } from "../explainer/runtime.ts";
import { readFileSync } from "node:fs";
import type { StyleOptions } from "../styles.ts";
import type { Timing } from "../types.ts";

export type PreviewKind = "look" | "draft";
export interface PreviewRequest { kind: PreviewKind; style?: string; styleOptions?: StyleOptions; scenes?: number }
export interface PreviewResult { key: string; kind: PreviewKind; type: "image" | "video"; file: string; cached: boolean }

// Layouts use pixel sizes designed for the full 1080x1920 canvas, so previews are built at that size and then shrunk.
const SMALL_WIDTH = 360;
const dirFor = (slug: string) => join(WORK, ".cache", "previews", slug);
const ext = (k: PreviewKind) => (k === "look" ? "png" : "mp4");

/** What a preview depends on. Same inputs, same key, same file. */
export function previewKey(slug: string, req: PreviewRequest): string {
  const pr = openProject(slug);
  const script = readScript(pr);
  if (!script) throw new Error("Write the script first.");
  const n = Math.max(1, Math.min(req.scenes ?? (req.kind === "look" ? 1 : 3), script.scenes.length));
  const dirFile = pr.p("direction.json");
  const brief = readJson<any>(pr.p("brief.json"));
  return hashOf({
    v: 2, kind: req.kind, n, style: req.style ?? pr.style?.id ?? null,
    styleOptions: req.styleOptions ?? pr.styleOptions ?? null,
    styleDefaults: pr.config.styleDefaults ?? null,
    scenes: script.scenes.slice(0, n).map(s => [s.narration, s.onScreen, s.visual]),
    voice: req.kind === "draft" ? voiceEngine(pr) : null,
    presenter: { config: pr.config.presenter ?? null, brief: brief.presenter ?? null },
    video: pr.config.video,
    channel: pr.config.channel,
    direction: !req.style || req.style === pr.style?.id ? (existsSync(dirFile) ? readJson(dirFile) : null) : null,
  }).slice(0, 16);
}

export function previewFile(slug: string, key: string, kind: PreviewKind): string { return join(dirFor(slug), `${key}.${ext(kind)}`); }

export function cachedPreview(slug: string, req: PreviewRequest): PreviewResult | null {
  const key = previewKey(slug, req), file = previewFile(slug, key, req.kind);
  return existsSync(file) ? { key, kind: req.kind, type: req.kind === "look" ? "image" : "video", file, cached: true } : null;
}

export async function makePreview(slug: string, req: PreviewRequest, log: (s: string) => void = s => console.log(s)): Promise<PreviewResult> {
  const hit = cachedPreview(slug, req);
  if (hit) { log("  ✓ already made for these choices"); return hit; }
  const real = openProject(slug);
  const script = readScript(real)!;
  const key = previewKey(slug, req);
  const n = Math.max(1, Math.min(req.scenes ?? (req.kind === "look" ? 1 : 3), script.scenes.length));
  const styleId = req.style ?? real.style?.id;
  const sameStyle = !req.style || req.style === real.style?.id;

  // 1. An isolated copy with just the first scenes. Reuse anything already made for the same look.
  const scratch = join(dirFor(slug), `_work-${key}`);
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(scratch, { recursive: true });
  const brief = readJson<any>(real.p("brief.json"));
  writeJson(join(scratch, "brief.json"), { ...brief, ...(styleId ? { style: styleId } : {}) });
  const ids = new Set(script.scenes.slice(0, n).map(s => s.id));
  writeJson(join(scratch, "script.json"), { ...script, scenes: script.scenes.slice(0, n) });
  if (sameStyle && existsSync(real.p("direction.json"))) copyFileSync(real.p("direction.json"), join(scratch, "direction.json"));
  for (const sub of ["assets", "audio"]) {
    if (!existsSync(real.p(sub))) continue;
    if (sub === "assets" && !sameStyle) continue;   // pictures belong to a look; another look draws its own
    mkdirSync(join(scratch, sub), { recursive: true });
    for (const f of readdirSync(real.p(sub))) if ([...ids].some(id => f === id || f.startsWith(`${id}.`))) cpSync(real.p(sub, f), join(scratch, sub, f));
  }

  // 2. Build it there: small, and silent when only a picture is wanted.
  const cfg = real.config;
  const pr = projectFrom(scratch, slug, {
    style: styleId,
    ...(req.styleOptions ? { styleOptions: req.styleOptions } : {}),
    config: { providers: { ...cfg.providers, ...(req.kind === "look" ? { tts: "silent" } : {}) } },
  });
  log("  drawing the pictures…");
  await visualsStage(pr);
  log("  making the voice…");
  await voiceStage(pr);
  composeStage(pr, true);
  mkdirSync(dirFor(slug), { recursive: true });
  const out = previewFile(slug, key, req.kind);

  if (req.kind === "look") {
    const timing = readJson<Timing>(pr.p("timing.json"));
    const first = timing.scenes[0];
    const at = Number((first.start + first.duration * 0.85).toFixed(2));   // late in the scene, when most of it is on screen
    if (usesFilmMode(pr) && existsSync(filmHtmlPath(pr))) {
      refreshFilmTiming(pr);
      const root = await ensureExplainerRepo();
      const script = readScript(pr)!;
      const data = buildFilmData(pr, script, timing);
      const staged = stageSceneHtml(root, `preview-${key}`, readFileSync(filmHtmlPath(pr), "utf8"));
      const rawPng = join(scratch, "look.png");
      await capturePoster({ root, targetAbs: staged.absPath, aspect: data.aspect, time: Math.min(at, Math.max(0.05, data.duration - 0.05)), outPng: rawPng, scale: 0.5, timeoutMs: 180_000 });
      run("ffmpeg", ["-y", "-v", "error", "-i", rawPng, "-vf", `scale=${SMALL_WIDTH}:-2`, out]);
    } else {
      const hf = hyperframesCmd();
      if (!hf) throw new Error("The video maker isn't installed.");
      ensureHyperframesEnv();
      const shots = join(scratch, "shots");
      run(hf[0], [...hf[1], "snapshot", ".", "--at", at.toFixed(2), "--no-end", "-o", shots], { cwd: pr.p("video") });
      const png = readdirSync(shots).find(f => f.endsWith(".png")) ?? readdirSync(join(shots, "raw")).find(f => f.endsWith(".png"));
      if (!png) throw new Error("The picture could not be captured.");
      run("ffmpeg", ["-y", "-v", "error", "-i", existsSync(join(shots, png)) ? join(shots, png) : join(shots, "raw", png), "-vf", `scale=${SMALL_WIDTH}:-2`, out]);
    }
  } else {
    log("  making a draft…");
    await renderStage(pr, true, { quality: "draft", fps: 15 });
    run("ffmpeg", ["-y", "-v", "error", "-i", pr.p("out", `${slug}.mp4`), "-vf", `scale=${SMALL_WIDTH}:-2`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-movflags", "+faststart", out]);
  }
  rmSync(scratch, { recursive: true, force: true });
  log(`  ✓ ready`);
  return { key, kind: req.kind, type: req.kind === "look" ? "image" : "video", file: out, cached: false };
}
