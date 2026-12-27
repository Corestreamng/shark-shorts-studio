/**
 * Project media folders, Markdown guide parsing, animated GIF conversion, and guided video prompts.
 *
 * - Any style (including code-drawn styles) lets the user attach images, GIFs, or video clips per scene or from a folder.
 * - Images and GIFs may be generated or supplied; video-generation models are never used. When a scene calls for a video
 *   clip and none is supplied, we emit a guided video prompt so the user can record or create the clip externally.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { readJson, run, writeJson } from "../lib/util.ts";
import { assetFile, assetMetaPath } from "./graph.ts";
import { extractStyleGrammar } from "../styles/grammar.ts";
import { hasConfiguredImageGenerator } from "../providers/image.ts";
import { effectiveVisualEngine, type Brief, type Project } from "../project.ts";
import type { ArtStyle } from "../styles.ts";
import type { FormatConfig, Scene, Script } from "../types.ts";

export interface ImagePromptPacket {
  sceneId: string;
  index: number;
  total: number;
  aspect: "9:16" | "16:9";
  anchorHint: string;
  prompt: string;
}
export interface ImagePromptBundle {
  hasImageGenerator: boolean;
  aspect: "9:16" | "16:9";
  castSheetPrompt: string;
  allMarkdown: string;
  scenes: Record<string, ImagePromptPacket>;
}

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
  if (effectiveVisualEngine(pr) === "film") return out;   // the film covers every scene
  for (const sc of script?.scenes ?? []) {
    const p = videoGuidePath(pr, sc.id);
    if (existsSync(p)) out[sc.id] = readJson<VideoGuide>(p);
    else if (sc.visual.mediaKind === "video" && !assetFile(pr, sc.id)) out[sc.id] = buildVideoGuide(sc, pr.style, pr.format);
  }
  return out;
}

/**
 * Build a standalone, context-aware prompt packet for one scene so users WITHOUT an image-generation LLM/API
 * can paste it straight into ChatGPT, Gemini, Midjourney, or Flux and get style-locked, flow-consistent frames.
 */
export function buildSceneImagePromptPacket(
  pr: Project,
  script: Script,
  sceneIndex: number,
  topicText = "",
): ImagePromptPacket {
  const sc = script.scenes[sceneIndex];
  const prev = sceneIndex > 0 ? script.scenes[sceneIndex - 1] : null;
  const next = sceneIndex < script.scenes.length - 1 ? script.scenes[sceneIndex + 1] : null;
  const aspect: "9:16" | "16:9" = pr.config.video.width > pr.config.video.height ? "16:9" : "9:16";
  const grammar = extractStyleGrammar(pr.style, `${topicText} ${script.title} ${sc.narration}`);
  const v = sc.visual;
  const usedLocks = (v.uses ?? []).map(id => {
    const lock = script.locks?.find(l => l.id === id);
    if (!lock) return null;
    const shared = script.scenes.filter(x => (x.visual.uses ?? []).includes(id)).map(x => x.id);
    return `- ${lock.label}: ${lock.phrase}${shared.length > 1 ? ` (must stay IDENTICAL across scenes: ${shared.join(", ")})` : ""}`;
  }).filter(Boolean) as string[];
  const arcSummary = script.scenes
    .map((x, idx) => `${idx + 1}. [${x.id}] ${x.id === sc.id ? ">>> THIS SCENE: " : ""}${(x.onScreen || x.visual.setting || x.narration).slice(0, 80).replace(/\s+/g, " ")}`)
    .join("\n");
  const safeBand = grammar.captionZone === "top"
    ? `Leave clean, uncluttered breathing room in the TOP 22% of the frame for captions.`
    : `Leave clean, uncluttered breathing room in the BOTTOM 22% of the frame for captions.`;
  const anchorHint = sceneIndex === 0
    ? "Generate this first — save it as your visual anchor for palette, lighting, and character look."
    : "Tip: Attach your saved Scene 1 image as a style reference before pasting this prompt so lighting, colors, and faces stay identical.";

  const asList = (x: unknown): string[] => Array.isArray(x) ? x.map(String).filter(Boolean) : typeof x === "string" && x.trim() ? [x.trim()] : [];
  const subjList = asList(v.subjects);
  const detList = asList(v.groundingDetails);
  const sections = [
    `Generate ONE single ${aspect} ${aspect === "16:9" ? "landscape widescreen" : "vertical portrait"} still illustration for Scene ${sceneIndex + 1} of ${script.scenes.length} ("${sc.id}") of "${script.title}".`,
    `=== 1. MASTER STYLE LOCK (KEEP IDENTICAL ACROSS ALL SCENES) ===\nMedium: ${grammar.medium}\nPalette (${grammar.mode} ground): ground ${grammar.palette.ground}, ink/primary ${grammar.palette.ink}, accent ${grammar.palette.accent}, secondary accent ${grammar.palette.accent2}, muted ${grammar.palette.dim}.\nFinish & lighting: ${grammar.finish.join("; ")}; ${grammar.craft.lighting}.${script.styleBible ? `\nStyle bible: ${script.styleBible}` : ""}`,
    `=== 2. FULL VIDEO ARC (CONTEXT & FLOW AWARENESS) ===\n${arcSummary}`,
    `=== 3. SCENE FLOW & TRANSITION ===\n${prev ? `Previous scene (${prev.id}) ended on: ${prev.visual.after || prev.visual.prompt}\n` : "Opening shot — establish the tone and world immediately.\n"}Transition from previous: ${v.transitionFromPrev || (prev ? "smooth visual continuation preserving horizon, palette, and lighting" : "opening frame")}\n${next ? `Next scene (${next.id}) moves to: ${next.visual.setting || next.visual.prompt.slice(0, 110)}` : "Final closing frame — land the story payoff cleanly."}`,
    `=== 4. WHAT TO DRAW IN THIS SHOT ===\nSpoken line: "${sc.narration}"\nVisual brief: ${v.prompt}${v.setting ? `\nSetting / era / time: ${v.setting}` : ""}${subjList.length ? `\nSubjects: ${subjList.join(", ")}` : ""}${v.action ? `\nVisible action: ${v.action}` : ""}${v.before && v.after ? `\nState change: from "${v.before}" -> "${v.after}"` : ""}${detList.length ? `\nGrounded details to include: ${detList.join(", ")}` : ""}`,
    ...(usedLocks.length ? [`=== 5. CONTINUITY LOCKS (MATCH VERBATIM) ===\n${usedLocks.join("\n")}`] : []),
    `=== 6. COMPOSITION, SAFE ZONE & DO-NOT-DRAW ===\nAspect ratio: ${aspect}. ${safeBand}\nNO baked-in text, NO captions, NO watermarks, NO logos${/\bsplit[- ]screen\b/i.test(sc.visual.prompt + " " + (sc.visual.setting ?? "")) ? "" : ", NO split-screen collages"}.\nDo NOT switch visual medium or ground polarity.${grammar.bannedDemoNouns.length ? `\nDo NOT include unrelated props: ${grammar.bannedDemoNouns.slice(0, 14).join(", ")}.` : ""}`,
  ];
  return {
    sceneId: sc.id,
    index: sceneIndex + 1,
    total: script.scenes.length,
    aspect,
    anchorHint,
    prompt: sections.join("\n\n"),
  };
}

/** One-shot reference sheet prompt covering every recurring character/location/prop lock + master Style Lock. */
export function buildCastSheetPrompt(pr: Project, script: Script, topicText = ""): string {
  const grammar = extractStyleGrammar(pr.style, `${topicText} ${script.title}`);
  const locks = script.locks ?? [];
  const lockBlock = locks.length
    ? locks.map(l => `- ${l.label}: ${l.phrase}`).join("\n")
    : `- Main visual world for "${script.title}" (no separate character locks declared yet).`;
  return [
    `Create ONE cohesive visual reference sheet (16:9 wide) fixing the look of "${script.title}" before generating individual scenes.`,
    `STYLE LOCK: ${grammar.medium}. Ground ${grammar.palette.ground} (${grammar.mode}), ink ${grammar.palette.ink}, accent ${grammar.palette.accent}, secondary accent ${grammar.palette.accent2}. Finish: ${grammar.finish.join("; ")}. Lighting: ${grammar.craft.lighting}.${script.styleBible ? ` ${script.styleBible}` : ""}`,
    `CHARACTERS, LOCATIONS & KEY PROPS (keep identical in every future scene):\n${lockBlock}`,
    `Show clean side-by-side panels with neutral poses/views so this single sheet can be attached as a style and character reference in future scene prompts. No text labels, no watermarks.`,
  ].join("\n\n");
}

/** Build the complete per-project image prompt bundle (packets + cast sheet + batch Markdown). */
export function buildImagePromptBundle(pr: Project, script: Script | null): ImagePromptBundle | null {
  if (!script?.scenes?.length) return null;
  const brief = existsSync(pr.p("brief.json")) ? readJson<Brief>(pr.p("brief.json")) : { format: pr.format.id, topic: script.title };
  const topicText = `${brief.topic ?? ""} ${brief.notes ?? ""}`;
  const aspect: "9:16" | "16:9" = pr.config.video.width > pr.config.video.height ? "16:9" : "9:16";
  const castSheetPrompt = buildCastSheetPrompt(pr, script, topicText);
  const scenes: Record<string, ImagePromptPacket> = {};
  const mdParts = [
    `# Image Generation Prompts — ${script.title}`,
    `> Aspect: **${aspect}** · Scenes: **${script.scenes.length}** · Style: **${pr.style?.label ?? pr.format.label}**`,
    `> **Tip for consistent results:** Generate the **Cast & World Reference Sheet** and **Scene 1** first, then attach them as visual references when generating Scenes 2–${script.scenes.length}. Save downloaded files as \`s1.png\`, \`s2.png\`, ... into one folder and click **Scan & match folder** (or upload each file straight onto its scene tile).`,
    `## Cast & World Reference Sheet\n\`\`\`text\n${castSheetPrompt}\n\`\`\``,
  ];
  for (let i = 0; i < script.scenes.length; i++) {
    const pkt = buildSceneImagePromptPacket(pr, script, i, topicText);
    scenes[pkt.sceneId] = pkt;
    mdParts.push(`## Scene ${pkt.index} · ${pkt.sceneId}\n_${pkt.anchorHint}_\n\`\`\`text\n${pkt.prompt}\n\`\`\``);
  }
  return {
    hasImageGenerator: hasConfiguredImageGenerator(pr.config.providers.image),
    aspect,
    castSheetPrompt,
    allMarkdown: mdParts.join("\n\n---\n\n") + "\n",
    scenes,
  };
}

/** Save `out/image-prompts.md` so CLI & desktop users can open/copy the complete prompt sheet directly. */
export function saveImagePrompts(pr: Project, script: Script): string | null {
  const bundle = buildImagePromptBundle(pr, script);
  if (!bundle) return null;
  const outDir = pr.p("out");
  mkdirSync(outDir, { recursive: true });
  const fp = join(outDir, "image-prompts.md");
  writeFileSync(fp, bundle.allMarkdown, "utf8");
  return fp;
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
