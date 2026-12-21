/**
 * Explainer-video film pipeline.
 *
 * Every catalog style wraps the upstream doorlessai/explainer-video style:
 * - ONE continuous `video/film.html` is authored by the local OpenAI-compatible endpoint
 *   using the explainer-video skill + the style's STYLE.md/demo as the quality bar.
 * - `window.__EXPLAINER_DATA__` carries the exact Kokoro shot and caption timing into the scene.
 * - Generated HTML is linted and verified in headless Chrome on 16:9 + 9:16 before being saved.
 * - Rendering uses the upstream repo's runtime (ExplainerStage) with our long-timeout capture.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { ensureDir, log, readJson, round, writeJson } from "../lib/util.ts";
import { ensureExplainerRepo, requireExplainerRoot, stageSceneHtml } from "../explainer/repo.ts";
import { generateExplainerScene, injectExplainerData, type ExplainerData } from "../explainer/generate.ts";
import { lintExplainerHtml, renderExplainerScene, validateExplainerScene } from "../explainer/runtime.ts";
import { mockExplainerHtml } from "../explainer/mock.ts";
import type { Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

export interface FilmShot {
  id: string;
  start: number;
  end: number;
  title: string;
  narration: string;
  visualPrompt: string;
  onScreen?: string;
}
export interface FilmCaption { text: string; start: number; end: number }
export interface FilmData extends ExplainerData {
  id: string;
  styleId: string;
  styleLabel: string;
  aspect: "9:16" | "16:9";
  width: number;
  height: number;
  fps: number;
  duration: number;
  shots: FilmShot[];
  captions: FilmCaption[];
}

export interface FilmMeta {
  styleId: string;
  explainerExample: string;
  provider: string;
  model?: string;
  routedVia?: string;
  duration: number;
  shots: number;
  attempts: number;
  probeOk: boolean;
  probeSummary: string;
  validation?: Record<string, any>;
  at: string;
}

export const filmHtmlPath = (pr: Project) => pr.p("video", "film.html");
export const filmMetaPath = (pr: Project) => pr.p("video", "film.meta.json");

/** True when the project uses any explainer-video catalog style. */
export function usesFilmMode(pr: Project): boolean {
  return Boolean(pr.style?.explainerExample);
}

export function loadFilmMeta(pr: Project): FilmMeta | null {
  const p = filmMetaPath(pr);
  return existsSync(p) ? readJson<FilmMeta>(p) : null;
}

/** Build deterministic shot & caption timing data from `script.json` + optional `timing.json`. */
export function buildFilmData(pr: Project, script: Script, timing?: Timing | null): FilmData {
  const { width, height, fps } = pr.config.video;
  const aspect: "9:16" | "16:9" = width > height ? "16:9" : "9:16";
  const brief = existsSync(pr.p("brief.json")) ? readJson<any>(pr.p("brief.json")) : { topic: script.title };

  const shots: FilmShot[] = [];
  let cursor = 0;
  for (let i = 0; i < script.scenes.length; i++) {
    const sc = script.scenes[i];
    const tm = timing?.scenes?.[i];
    const estWords = sc.narration.trim().split(/\s+/).filter(Boolean).length;
    const dur = tm ? tm.duration : Math.max(3.2, estWords / 2.65);
    const start = round(tm ? tm.start : cursor);
    const end = round(start + dur);
    cursor = end;
    shots.push({
      id: sc.id,
      start,
      end,
      title: sc.onScreen?.trim() || sc.visual.prompt.split(/[.,;]/)[0].slice(0, 38).trim() || `Beat ${i + 1}`,
      narration: sc.narration,
      visualPrompt: sc.visual.prompt,
      ...(sc.onScreen ? { onScreen: sc.onScreen } : {}),
    });
  }
  const duration = round(timing?.total ?? cursor);

  // Build crisp short caption chunks from Kokoro word timestamps (or evenly spaced per shot).
  const captions: FilmCaption[] = [];
  if (timing?.words?.length) {
    const maxChunk = 5;
    let chunk: typeof timing.words = [];
    for (let i = 0; i < timing.words.length; i++) {
      const w = timing.words[i];
      chunk.push(w);
      const endPunct = /[.!?,;:]$/.test(w.text);
      if (chunk.length >= maxChunk || endPunct || i === timing.words.length - 1) {
        captions.push({
          text: chunk.map(x => x.text).join(" "),
          start: round(chunk[0].start),
          end: round(Math.max(chunk[0].start + 0.35, chunk[chunk.length - 1].end)),
        });
        chunk = [];
      }
    }
  } else {
    for (const sh of shots) {
      captions.push({ text: sh.narration, start: round(sh.start + 0.1), end: round(Math.max(sh.start + 0.5, sh.end - 0.1)) });
    }
  }

  return {
    id: pr.slug,
    title: script.title,
    topic: brief.topic,
    styleId: pr.style?.id ?? "custom",
    styleLabel: pr.style?.label ?? pr.format.label,
    aspect,
    width,
    height,
    fps,
    duration,
    shots,
    captions,
  };
}

/** Inject or replace `window.__EXPLAINER_DATA__` in an authored film HTML document. */
export function injectFilmData(html: string, data: FilmData | ExplainerData): string {
  return injectExplainerData(html, {
    duration: data.duration,
    fps: data.fps,
    title: data.title,
    topic: data.topic,
    shots: data.shots,
    captions: data.captions,
  });
}

/** Update an existing `video/film.html` with fresh `timing.json` / `captions` without regenerating the film. */
export function refreshFilmTiming(pr: Project): boolean {
  const fp = filmHtmlPath(pr);
  if (!existsSync(fp)) return false;
  const script = readJson<Script>(pr.p("script.json"));
  const timing = existsSync(pr.p("timing.json")) ? readJson<Timing>(pr.p("timing.json")) : null;
  const data = buildFilmData(pr, script, timing);
  const raw = readFileSync(fp, "utf8");
  writeFileSync(fp, injectFilmData(raw, data));
  return true;
}

/** Static lint for generated explainer HTML (delegates to the explainer wrapper). */
export function lintFilm(html: string): string[] {
  return lintExplainerHtml(html, existsSync(requireExplainerRootSafe()) ? requireExplainerRootSafe() : undefined);
}
function requireExplainerRootSafe(): string {
  try { return requireExplainerRoot(); } catch { return ""; }
}

/** Extract clean HTML document from an LLM reply (handles fenced code blocks or raw HTML). */
export { extractHtml } from "../explainer/runtime.ts";

/** Generate (or regenerate) the continuous `video/film.html` using the explainer-video skill via the local endpoint. */
export async function generateFilm(pr: Project, script: Script, timing?: Timing | null): Promise<FilmMeta> {
  const ex = pr.style?.explainerExample;
  if (!ex) throw new Error(`Style "${pr.style?.id}" has no explainer-video style attached.`);
  const root = await ensureExplainerRepo();
  const data = buildFilmData(pr, script, timing);
  const brief = existsSync(pr.p("brief.json")) ? readJson<any>(pr.p("brief.json")) : { topic: script.title };
  ensureDir(pr.p("video"));
  const fp = filmHtmlPath(pr);

  if (pr.config.providers.llm === "mock") {
    const dataFull: FilmData = { ...data };
    const mockHtml = injectFilmData(mockExplainerHtml({
      styleId: pr.style!.id, styleLabel: pr.style!.label, topic: brief.topic ?? script.title, title: script.title,
      duration: data.duration, fps: data.fps, palette: pr.style!.swatch, data: dataFull,
    }), dataFull);
    writeFileSync(fp, mockHtml);
    const meta: FilmMeta = {
      styleId: pr.style!.id, explainerExample: ex, provider: "mock", duration: data.duration, shots: data.shots.length,
      attempts: 1, probeOk: true, probeSummary: "mock offline scene", at: new Date().toISOString(),
    };
    writeJson(filmMetaPath(pr), meta);
    log.ok(`continuous film written in mock mode (${pr.style!.label})`);
    return meta;
  }
  const gen = await generateExplainerScene({
    root,
    provider: pr.config.providers.llm,
    styleSlug: ex,
    styleLabel: pr.style!.label,
    topic: brief.topic ?? script.title,
    title: script.title,
    duration: data.duration,
    fps: data.fps,
    aspect: data.aspect,
    mode: "film",
    captions: data.captions,
    shots: data.shots,
    data: {
      duration: data.duration, fps: data.fps, title: data.title, topic: data.topic,
      shots: data.shots, captions: data.captions,
    },
    validate: true,
    maxAttempts: 3,
    timeoutMs: 260_000,
    retries: 6,
    log: msg => log.info(msg),
  });

  // Ensure the returned HTML carries the latest timing data even if the model wrote its own block.
  const html = injectFilmData(gen.html, data);
  writeFileSync(fp, html);
  const a = gen.validation?.aspects ?? {};
  const summary = Object.entries(a).map(([k, v]: [string, any]) => `${k}: ${v.passed ? "ok" : "fail"} (texts ${v.textCount}, motion ${v.maxMotionDiff})`).join(" · ");
  const meta: FilmMeta = {
    styleId: pr.style!.id,
    explainerExample: ex,
    provider: gen.provider,
    ...(gen.model ? { model: gen.model } : {}),
    ...(gen.routedVia ? { routedVia: gen.routedVia } : {}),
    duration: data.duration,
    shots: data.shots.length,
    attempts: gen.attempts,
    probeOk: true,
    probeSummary: `${gen.model ? `${gen.model}${gen.routedVia ? ` via ${gen.routedVia}` : ""} · ` : ""}${summary || "readcheck ok"}`,
    ...(gen.validation ? { validation: Object.fromEntries(Object.entries(gen.validation.aspects).map(([k, v]) => [k, { passed: v.passed, minPixelStd: v.minPixelStd, maxMotionDiff: v.maxMotionDiff, textCount: v.textCount }])) } : {}),
    at: new Date().toISOString(),
  };
  writeJson(filmMetaPath(pr), meta);
  log.ok(`explainer film verified in Chrome (${meta.probeSummary}, ${gen.attempts} attempt${gen.attempts === 1 ? "" : "s"})`);
  return meta;
}

/** Re-validate a project film HTML without calling the LLM (useful for QA/tests). */
export async function probeFilm(pr: Project): Promise<{ ok: boolean; issues: string[] }> {
  const fp = filmHtmlPath(pr);
  if (!existsSync(fp)) return { ok: false, issues: ["video/film.html is missing"] };
  const html = readFileSync(fp, "utf8");
  const root = await ensureExplainerRepo();
  const lint = lintExplainerHtml(html, root);
  if (lint.length) return { ok: false, issues: lint };
  const script = readJson<Script>(pr.p("script.json"));
  const timing = existsSync(pr.p("timing.json")) ? readJson<Timing>(pr.p("timing.json")) : null;
  const data = buildFilmData(pr, script, timing);
  const staged = stageSceneHtml(root, `probe-${pr.slug}`, html);
  const rep = await validateExplainerScene({ root, targetAbs: staged.absPath, aspects: [data.aspect], samples: 5, duration: data.duration, timeoutMs: 120_000 });
  return { ok: rep.passed, issues: rep.issues };
}

/** Capture `video/film.html` at the project's configured resolution and mux `audio/mix.m4a`. */
export async function renderFilm(
  pr: Project,
  opts: { quality?: "draft" | "looks" | "delivery"; fps?: number; scale?: number } = {},
): Promise<string> {
  const script = readJson<Script>(pr.p("script.json"));
  const timing = readJson<Timing>(pr.p("timing.json"));
  const data = buildFilmData(pr, script, timing);
  const fps = opts.fps ?? (Number(process.env.STUDIO_RENDER_FPS) || data.fps || 24);
  const quality = opts.quality ?? (process.env.STUDIO_RENDER_QUALITY as "draft" | "looks" | "delivery" | undefined) ?? "looks";
  const crf = quality === "draft" ? "24" : quality === "delivery" ? "18" : "21";
  const scale = opts.scale ?? (Number(process.env.STUDIO_EXPLAINER_SCALE) || 1);

  refreshFilmTiming(pr);
  const root = await ensureExplainerRepo();
  const fp = filmHtmlPath(pr);
  if (!existsSync(fp)) throw new Error(`Missing ${fp} — run visuals first.`);
  const html = readFileSync(fp, "utf8");
  const staged = stageSceneHtml(root, `project-${pr.slug}`, html);
  const out = pr.p("out", `${pr.slug}.mp4`);
  const audio = pr.p("audio", "mix.m4a");

  log.info(`rendering explainer film (${data.aspect}, ${data.duration}s @ ${fps}fps, scale ${scale})…`);
  const res = await renderExplainerScene({
    root,
    targetAbs: staged.absPath,
    aspect: data.aspect,
    fps,
    duration: data.duration,
    scale,
    outMp4: out,
    audioPath: existsSync(audio) ? audio : null,
    crf: Number(crf),
    timeoutMs: 240_000,
    onProgress: (i, total) => {
      if (i > 0 && i % Math.max(1, Math.floor(total / 4)) === 0) log.info(`  rendered ${i}/${total} frames (${Math.round((i / total) * 100)}%)`);
    },
  });
  if (res.meta.duration && Math.abs(res.meta.duration - data.duration) > 0.5) {
    log.warn(`film stage duration ${res.meta.duration.toFixed(2)}s differs from timing total ${data.duration.toFixed(2)}s`);
  }
  log.ok(`${out} (${res.width}x${res.height}, ${res.frames} frames @ ${fps}fps)`);
  return out;
}
