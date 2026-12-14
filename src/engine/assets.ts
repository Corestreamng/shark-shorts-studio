/**
 * Project media folders, Markdown guide parsing, animated GIF conversion, and guided video prompts.
 *
 * - Any style (including code-drawn styles) lets the user attach images, GIFs, or video clips per scene or from a folder.
 * - Images and GIFs may be generated or supplied; video-generation models are never used. When a scene calls for a video
 *   clip and none is supplied, we emit a guided video prompt so the user can record or create the clip externally.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { readJson, run, writeJson } from "../lib/util.ts";
import { assetFile, assetMetaPath } from "./graph.ts";
import type { Project } from "../project.ts";
import type { ArtStyle } from "../styles.ts";
import type { FormatConfig, Scene, Script } from "../types.ts";

export const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
export const GIF_EXTS = new Set([".gif"]);
export const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm"]);
export type ScannedKind = "image" | "gif" | "video";

export interface MarkdownFigure { alt: string; rawTarget: string; fileName: string; resolvedPath: string | null; mdFile: string }
export interface MarkdownGuide { file: string; title: string; figures: MarkdownFigure[]; excerpt: string }
export interface ScannedAsset { name: string; path: string; kind: ScannedKind; bytes: number; caption?: string; guideFile?: string }
export interface AssetMatch { sceneId: string; file: string; name: string; kind: ScannedKind; reason: string; score: number }
export interface VideoGuide { sceneId: string; prompt: string; durationSeconds: number; aspect: "9:16" | "16:9"; camera: string; tips: string[] }

function walkFiles(dir: string, maxDepth: number, depth = 0): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (depth < maxDepth) out.push(...walkFiles(p, maxDepth, depth + 1)); }
    else out.push(p);
  }
  return out;
}

export function kindForExt(ext: string): ScannedKind | null {
  const e = ext.toLowerCase();
  if (IMAGE_EXTS.has(e)) return "image";
  if (GIF_EXTS.has(e)) return "gif";
  if (VIDEO_EXTS.has(e)) return "video";
  return null;
}

/** Parse Markdown guides and resolve `![caption](path)` links against relative paths or `assetsDir` basenames. */
export function parseMarkdownGuides(docsDir: string, assetsDir?: string): MarkdownGuide[] {
  const mdFiles = walkFiles(docsDir, 3).filter(f => f.toLowerCase().endsWith(".md"));
  const assetByName = new Map<string, string>();
  if (assetsDir && existsSync(assetsDir)) {
    for (const f of walkFiles(assetsDir, 2)) {
      if (kindForExt(extname(f))) assetByName.set(basename(f).toLowerCase(), f);
    }
  }
  return mdFiles.map(mdFile => {
    const raw = readFileSync(mdFile, "utf8");
    const title = (raw.match(/^#\s+(.+)$/m)?.[1] ?? basename(mdFile, ".md")).trim();
    const figures: MarkdownFigure[] = [];
    for (const m of raw.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const alt = m[1].trim(), rawTarget = m[2].trim();
      const fileName = basename(rawTarget.split("?")[0]);
      const rel = resolve(dirname(mdFile), rawTarget);
      const resolvedPath = existsSync(rel) ? rel : assetByName.get(fileName.toLowerCase()) ?? null;
      figures.push({ alt, rawTarget, fileName, resolvedPath, mdFile });
    }
    const plain = raw.replace(/```[\s\S]*?```/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/[#>*`|]/g, " ").replace(/\s+/g, " ").trim();
    return { file: mdFile, title, figures, excerpt: plain.slice(0, 400) };
  });
}

const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(w => w.length >= 3));

/** Scan an assets folder (and optional Markdown guides folder) and suggest matches for each script scene. */
export function scanAssetsFolder(assetsDir: string, docsDir?: string, script?: Script | null): { files: ScannedAsset[]; guides: MarkdownGuide[]; matches: AssetMatch[] } {
  const full = resolve(assetsDir);
  if (!existsSync(full) || !statSync(full).isDirectory()) throw new Error(`Assets folder does not exist: ${assetsDir}`);
  const guides = parseMarkdownGuides(docsDir ? resolve(docsDir) : full, full);
  const captions = new Map<string, { caption: string; guideFile: string }>();
  for (const g of guides) {
    for (const fig of g.figures) {
      if (fig.resolvedPath && fig.alt && !captions.has(fig.resolvedPath)) captions.set(fig.resolvedPath, { caption: fig.alt, guideFile: g.file });
    }
  }
  const files: ScannedAsset[] = [];
  for (const p of walkFiles(full, 2)) {
    const kind = kindForExt(extname(p));
    if (!kind) continue;
    const cap = captions.get(p);
    files.push({ name: basename(p), path: p, kind, bytes: statSync(p).size, ...(cap ? { caption: cap.caption, guideFile: cap.guideFile } : {}) });
  }
  const matches: AssetMatch[] = [];
  if (script?.scenes?.length && files.length) {
    const used = new Set<string>();
    for (const sc of script.scenes) {
      const wantVideo = sc.visual?.mediaKind === "video";
      const okKind = (f: ScannedAsset) => !wantVideo || f.kind === "video";
      const exact = files.find(f => !used.has(f.path) && okKind(f) && basename(f.name, extname(f.name)).toLowerCase() === sc.id.toLowerCase());
      if (exact) {
        used.add(exact.path);
        matches.push({ sceneId: sc.id, file: exact.path, name: exact.name, kind: exact.kind, reason: `exact filename "${exact.name}"`, score: 100 });
        continue;
      }
      const need = tokens(`${sc.narration} ${sc.onScreen ?? ""} ${sc.visual?.prompt ?? ""}`);
      let best: { f: ScannedAsset; score: number; overlap: string[] } | null = null;
      for (const f of files) {
        if (used.has(f.path) || !okKind(f)) continue;
        const have = tokens(`${basename(f.name, extname(f.name))} ${f.caption ?? ""}`);
        const overlap = [...need].filter(w => have.has(w));
        const score = overlap.length;
        if (score > 0 && (!best || score > best.score)) best = { f, score, overlap };
      }
      if (best) {
        used.add(best.f.path);
        matches.push({ sceneId: sc.id, file: best.f.path, name: best.f.name, kind: best.f.kind, reason: `matched ${best.overlap.slice(0, 3).join(", ")}`, score: best.score });
      }
    }
  }
  return { files, guides, matches };
}

/** Copy selected files from a folder into `assets/<sceneId>.<ext>` and pin them as `source: "folder"`. */
export function importProjectAssets(pr: Project, assignments: { sceneId: string; file: string }[]): number {
  const dir = pr.p("assets");
  mkdirSync(dir, { recursive: true });
  let count = 0;
  for (const a of assignments) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(a.sceneId)) throw new Error(`Bad scene id: ${a.sceneId}`);
    const src = resolve(a.file);
    const ext = extname(src).toLowerCase();
    if (!existsSync(src) || !kindForExt(ext)) throw new Error(`Unsupported or missing asset file: ${a.file}`);
    const old = assetFile(pr, a.sceneId);
    if (old) rmSync(old, { force: true });
    const dest = join(dir, `${a.sceneId}${ext}`);
    copyFileSync(src, dest);
    writeJson(assetMetaPath(pr, a.sceneId), { source: "folder", originalPath: src });
    count++;
  }
  return count;
}

/** Build a guided video prompt for scenes that need a video clip (never calls a video-generation model). */
export function buildVideoGuide(scene: Scene, style: ArtStyle | null, format: FormatConfig, durationSeconds = 4, aspect: "9:16" | "16:9" = "9:16"): VideoGuide {
  const motion = scene.visual.motion && scene.visual.motion !== "static" ? scene.visual.motion : "push-in";
  const look = style?.imagePrompt ? `${style.imagePrompt}. ` : "";
  const explicit = scene.visual.videoGuide;
  const prompt = explicit?.prompt?.trim() || `${look}${scene.visual.prompt}. Smooth ${motion} camera movement, clean framing for ${aspect} vertical/wide captions, ${durationSeconds}s clip, no baked-in text.`;
  const camera = explicit?.camera?.trim() || `${motion} (${aspect}, ${Math.max(2, Math.round(durationSeconds))} s)`;
  return {
    sceneId: scene.id,
    prompt,
    durationSeconds: explicit?.durationSeconds ?? Math.max(2, Math.round(durationSeconds)),
    aspect: explicit?.aspect ?? aspect,
    camera,
    tips: [
      `Record or create a ${Math.max(2, Math.round(durationSeconds))}-second ${aspect} clip (.mp4, .mov, or .webm).`,
      "Keep important action near the center so captions at the top and bottom stay clear.",
      "Upload it on this scene or drop it into your project media folder.",
    ],
  };
}

export const videoGuidePath = (pr: Project, sceneId: string) => pr.p("assets", `${sceneId}.video-guide.json`);
export function saveVideoGuide(pr: Project, guide: VideoGuide) { writeJson(videoGuidePath(pr, guide.sceneId), guide); }
export function loadVideoGuides(pr: Project, script: Script | null): Record<string, VideoGuide> {
  const out: Record<string, VideoGuide> = {};
  for (const sc of script?.scenes ?? []) {
    const p = videoGuidePath(pr, sc.id);
    if (existsSync(p)) out[sc.id] = readJson<VideoGuide>(p);
    else if (sc.visual.mediaKind === "video" && !assetFile(pr, sc.id)) out[sc.id] = buildVideoGuide(sc, pr.style, pr.format);
  }
  return out;
}

/** Convert an existing frame sequence or rendered clip into an optimized animated GIF via ffmpeg. */
export function makeAnimatedGif(inputSpec: string, outGif: string, opts: { fps?: number; width?: number } = {}): string {
  const fps = Math.max(4, Math.min(24, opts.fps ?? 12));
  const width = Math.max(240, Math.min(1080, opts.width ?? 540));
  mkdirSync(dirname(outGif), { recursive: true });
  run("ffmpeg", [
    "-y", "-v", "error", "-i", inputSpec,
    "-vf", `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer`,
    outGif,
  ]);
  return outGif;
}
