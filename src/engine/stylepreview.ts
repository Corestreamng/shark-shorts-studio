/**
 * Catalog previews: one 5-second, 24 fps, 480p clip and one poster per style, built by the real pipeline from a fixed
 * sample scene. Deterministic and offline (no AI call, no network), so the same style always makes the same clip and
 * CI can build every preview and check it.
 *
 * Code-drawn styles use a hand-drawn sample scene shipped with the style (styles/samples/<id>/graphic.{html,js});
 * picture styles use the built-in placeholder art, which follows the style's palette.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolveTool, toolEnv } from "../lib/runtime.ts";
import { join } from "node:path";
import { projectFrom } from "../project.ts";
import { ROOT, run, writeJson } from "../lib/util.ts";
import { hashOf } from "./hash.ts";
import { loadArtStyle, type ArtStyle } from "../styles.ts";
import { cleanDirection, directStage, directionPath, styleDirection } from "../pipeline/direction.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { renderStage } from "../pipeline/render.ts";
import { graphicPath } from "../pipeline/graphics.ts";

/** Bump when the sample scene or the encoding changes, so every preview is rebuilt. */
export const PREVIEW_VERSION = 2;
export const PREVIEW = { width: 480, seconds: 5, fps: 24 } as const;

const SAMPLE = {
  title: "How a system works",
  hook: "Every system has a heart.",
  narration: "Every system has a heart. Find it first, and the rest falls into place.",
};

export const samplePath = (id: string, file: "graphic.html" | "graphic.js") => join(ROOT, "styles", "samples", id, file);
export const hasSample = (id: string) => existsSync(samplePath(id, "graphic.html")) && existsSync(samplePath(id, "graphic.js"));

/** What a preview depends on: the style, its sample scene, and the renderer version. */
export function styleContentHash(style: ArtStyle): string {
  return hashOf({
    v: PREVIEW_VERSION, style,
    html: hasSample(style.id) ? readFileSync(samplePath(style.id, "graphic.html"), "utf8") : null,
    js: hasSample(style.id) ? readFileSync(samplePath(style.id, "graphic.js"), "utf8") : null,
  }).slice(0, 16);
}

export interface StylePreviewResult { id: string; mp4: string; poster: string; contentHash: string }

export async function renderStylePreview(id: string, outDir: string, log: (s: string) => void = s => console.log(s)): Promise<StylePreviewResult> {
  const style = loadArtStyle(id);
  const code = style.graphics === "code";
  if (code && !hasSample(id)) throw new Error(`style "${id}" is code-drawn but has no sample scene (styles/samples/${id}/graphic.html and graphic.js)`);

  const scratch = join(outDir, "_work", id);
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(join(scratch, "assets"), { recursive: true });
  writeJson(join(scratch, "brief.json"), { format: style.formats[0], topic: SAMPLE.title, style: id, createdAt: "2026-01-01T00:00:00.000Z" });
  writeJson(join(scratch, "script.json"), {
    title: SAMPLE.title, format: style.formats[0], hook: SAMPLE.hook, cta: "",
    scenes: code
      ? [{ id: "s1", narration: SAMPLE.narration, onScreen: "", visual: { prompt: "a simple mechanism with moving parts", motion: "static" } }]
      : [
          { id: "s1", narration: "Every system has a heart.", onScreen: "Every system", visual: { prompt: "a bold geometric focal core with clear light", motion: "pan-left" } },
          { id: "s2", narration: "Find it first, and the rest falls into place.", onScreen: "Find it first", visual: { prompt: "an orbiting set of shapes snapping into balance", motion: "rise" } },
        ],
  });

  const base = projectFrom(scratch, `style-${id}`);
  const pr = projectFrom(scratch, `style-${id}`, {
    config: { providers: { ...base.config.providers, tts: "silent", image: "placeholder" }, video: { ...base.config.video, fps: PREVIEW.fps } },
  });

  if (code) {
    writeJson(graphicPath(pr, "s1"), { html: readFileSync(samplePath(id, "graphic.html"), "utf8"), js: readFileSync(samplePath(id, "graphic.js"), "utf8"), notes: "catalog sample", at: "2026-01-01T00:00:00.000Z", provider: "sample" });
    const fb = styleDirection(pr);
    writeJson(directionPath(pr), style.direction?.lock ? await directStage(pr) : cleanDirection(fb, fb));
  } else {
    await visualsStage(pr);   // placeholder art in the style's palette
  }
  await voiceStage(pr);
  composeStage(pr, true);
  renderStage(pr, true, { fps: PREVIEW.fps });

  mkdirSync(outDir, { recursive: true });
  const full = pr.p("out", `style-${id}.mp4`);
  const mp4 = join(outDir, `${id}.mp4`), poster = join(outDir, `${id}.webp`);
  // Small, smooth and shareable: 480 wide, exactly 5 s at 24 fps, no sound, tuned for flat graphics.
  run("ffmpeg", ["-y", "-v", "error", "-i", full, "-t", String(PREVIEW.seconds), "-vf", `scale=${PREVIEW.width}:-2:flags=lanczos,fps=${PREVIEW.fps}`, "-an",
    "-c:v", "libx264", "-preset", "veryslow", "-tune", "animation", "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
  run("ffmpeg", ["-y", "-v", "error", "-ss", "3.4", "-i", mp4, "-frames:v", "1", "-c:v", "libwebp", "-quality", "72", poster]);
  rmSync(scratch, { recursive: true, force: true });
  log(`  ✓ ${id}: ${(statSync(mp4).size / 1024).toFixed(0)} KB clip, ${(statSync(poster).size / 1024).toFixed(0)} KB poster`);
  return { id, mp4, poster, contentHash: styleContentHash(style) };
}

export interface PreviewCheck { ok: boolean; problems: string[]; metrics: { width: number; height: number; fps: number; seconds: number; frames: number; bytes: number; motion: number; duplicateShare: number; longestHold: number } }

/** Is it really a smooth 480p / 24 fps / 5 s clip with something moving? Measured from the decoded frames. */
export function checkPreview(mp4: string, limits: { maxBytes?: number } = {}): PreviewCheck {
  const probe = JSON.parse(run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=width,height,r_frame_rate,nb_read_frames,duration", "-of", "json", mp4]).stdout).streams[0];
  const [n, d] = String(probe.r_frame_rate).split("/").map(Number);
  const fps = d ? n / d : n;
  const seconds = Number(probe.duration);
  const frames = Number(probe.nb_read_frames);
  // Tiny grayscale frames: enough to tell a held frame from a moving one.
  const W = 48, H = 86;
  const r = spawnSync(resolveTool("ffmpeg"), ["-v", "error", "-i", mp4, "-vf", `scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28, env: toolEnv() });
  if (r.status !== 0) throw new Error(`could not read the frames of ${mp4}`);
  const buf = r.stdout as Buffer, size = W * H, count = Math.floor(buf.length / size);
  let total = 0, dup = 0, hold = 0, longest = 0;
  for (let f = 1; f < count; f++) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Math.abs(buf[f * size + i] - buf[(f - 1) * size + i]);
    const diff = sum / size;
    total += diff;
    if (diff < 0.05) { dup++; hold++; longest = Math.max(longest, hold); } else hold = 0;
  }
  const motion = count > 1 ? total / (count - 1) : 0;
  const bytes = statSync(mp4).size;
  const problems: string[] = [];
  if (probe.width !== PREVIEW.width) problems.push(`width is ${probe.width}, want ${PREVIEW.width}`);
  if (Math.abs(fps - PREVIEW.fps) > 0.01) problems.push(`${fps.toFixed(2)} fps, want ${PREVIEW.fps}`);
  if (Math.abs(seconds - PREVIEW.seconds) > 0.1) problems.push(`${seconds.toFixed(2)} s long, want ${PREVIEW.seconds}`);
  if (frames < PREVIEW.seconds * PREVIEW.fps - 2) problems.push(`only ${frames} frames`);
  if (motion < 0.3) problems.push(`looks static (average change ${motion.toFixed(2)})`);
  if (longest > PREVIEW.fps * 1.5) problems.push(`holds one picture for ${(longest / PREVIEW.fps).toFixed(1)} s`);
  if (limits.maxBytes && bytes > limits.maxBytes) problems.push(`${(bytes / 1024).toFixed(0)} KB is over the ${(limits.maxBytes / 1024).toFixed(0)} KB budget`);
  return { ok: !problems.length, problems, metrics: { width: probe.width, height: probe.height, fps, seconds, frames, bytes, motion: Math.round(motion * 100) / 100, duplicateShare: count > 1 ? Math.round((dup / (count - 1)) * 100) / 100 : 0, longestHold: longest } };
}
