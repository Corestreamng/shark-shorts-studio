/**
 * Catalog previews: one 5-second, 24 fps, 480p clip and one WebP screenshot per style,
 * rendered deterministically from each style's replicated `ExplainerStage` + Three.js/Canvas
 * example (or falls back to the HyperFrames scene sample when a custom sample scene is used).
 */
import { createServer, type Server } from "node:http";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { extname, join, normalize } from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";
import { chromePath } from "../lib/paths.ts";
import { resolveTool, toolEnv } from "../lib/runtime.ts";
import { ROOT, run, writeJson } from "../lib/util.ts";
import { hashOf } from "./hash.ts";
import { loadArtStyle, type ArtStyle } from "../styles.ts";
import { cleanDirection, directStage, directionPath, styleDirection } from "../pipeline/direction.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { renderStage } from "../pipeline/render.ts";
import { graphicPath } from "../pipeline/graphics.ts";
import { projectFrom } from "../project.ts";

/** Bump when sample capture or encoding parameters change. */
export const PREVIEW_VERSION = 3;
export const PREVIEW = { width: 480, seconds: 5, fps: 24 } as const;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".md": "text/markdown; charset=utf-8",
};

const SAMPLE = {
  title: "How a system works",
  hook: "Every system has a heart.",
  narration: "Every system has a heart. Find it first, and the rest falls into place.",
};

export const samplePath = (id: string, file: "graphic.html" | "graphic.js") => join(ROOT, "styles", "samples", id, file);
export const hasSample = (id: string) => existsSync(samplePath(id, "graphic.html")) && existsSync(samplePath(id, "graphic.js"));
export const examplePath = (id: string) => join(ROOT, "styles", "examples", id, "demo.html");
export const hasExample = (id: string) => existsSync(examplePath(id));

/** What a preview depends on: the style definition and its replicated example or sample scene. */
export function styleContentHash(style: ArtStyle): string {
  const ex = style.explainerExample;
  return hashOf({
    v: PREVIEW_VERSION,
    style,
    example: ex && hasExample(ex) ? readFileSync(examplePath(ex), "utf8") : null,
    html: hasSample(style.id) ? readFileSync(samplePath(style.id, "graphic.html"), "utf8") : null,
    js: hasSample(style.id) ? readFileSync(samplePath(style.id, "graphic.js"), "utf8") : null,
  }).slice(0, 16);
}

export interface StylePreviewResult { id: string; mp4: string; poster: string; contentHash: string }
export interface PreviewRenderContext { baseUrl: string; browser: Browser; close(): Promise<void> }

function findChromeBin(): string {
  const detected = chromePath();
  if (detected && existsSync(detected)) return detected;
  for (const c of ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) {
    if (existsSync(c)) return c;
  }
  throw new Error("Chrome/Chromium binary not found for deterministic WebGL/Canvas preview capture.");
}

export async function createPreviewRenderContext(): Promise<PreviewRenderContext> {
  const stylesRoot = join(ROOT, "styles");
  const srv: Server = createServer((req, res) => {
    try {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(u.pathname);
      if (pathname === "/favicon.ico") { res.writeHead(204); return res.end(); }
      if (!pathname.startsWith("/styles/")) { res.writeHead(404); return res.end("Not found"); }
      const file = normalize(join(ROOT, pathname));
      if (!file.startsWith(stylesRoot) || !existsSync(file)) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream" });
      res.end(readFileSync(file));
    } catch {
      res.writeHead(500);
      res.end("Error");
    }
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const addr = srv.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const browser = await puppeteer.launch({
    executablePath: findChromeBin(),
    headless: true,
    protocolTimeout: 300_000,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--font-render-hinting=none", "--hide-scrollbars", "--mute-audio"],
  });
  return {
    baseUrl,
    browser,
    async close() {
      await browser.close().catch(() => {});
      await new Promise<void>(r => srv.close(() => r()));
    },
  };
}

async function renderExplainerExamplePreview(
  style: ArtStyle,
  outDir: string,
  ctx: PreviewRenderContext,
  log: (s: string) => void,
): Promise<StylePreviewResult> {
  const ex = style.explainerExample!;
  mkdirSync(outDir, { recursive: true });
  const mp4 = join(outDir, `${style.id}.mp4`);
  const poster = join(outDir, `${style.id}.webp`);
  const tmpPng = join(outDir, `_poster_${style.id}.png`);

  const page = await ctx.browser.newPage();
  const ffBin = resolveTool("ffmpeg");
  try {
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 0.5 });
    await page.goto(`${ctx.baseUrl}/styles/examples/${ex}/demo.html?aspect=9:16&capture=1`, { waitUntil: "domcontentloaded", timeout: 300_000 });
    await page.waitForFunction(() => (window as any).READY === true && typeof (window as any).seekTo === "function", { timeout: 300_000, polling: 500 });
    const dur = Number(await page.evaluate(() => (window as any).DUR || (window as any).EXPLAINER_META?.duration || 15));

    const totalFrames = PREVIEW.seconds * PREVIEW.fps; // 120 frames
    // Probe 8 evenly spaced beats (up to ~76% of duration so end-card holds aren't chosen),
    // verifying both sub-steps animate so editorial card transitions catch the swipe/build action.
    const candidates: number[] = [];
    const maxStart = Math.max(0.4, Math.min(dur - 2.6, dur * 0.76));
    const probes = 8;
    for (let k = 0; k < probes; k++) {
      candidates.push(Math.round((0.4 + ((maxStart - 0.4) * k) / Math.max(1, probes - 1)) * 10) / 10);
    }
    const scored: { start: number; score: number }[] = [];
    for (const c of candidates) {
      await page.evaluate((sec: number) => (window as any).seekTo(sec), c);
      const b0 = await page.screenshot({ type: "png" }) as Buffer;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), Math.min(dur - 0.05, c + 0.65));
      const b1 = await page.screenshot({ type: "png" }) as Buffer;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), Math.min(dur - 0.05, c + 1.55));
      const b2 = await page.screenshot({ type: "png" }) as Buffer;
      if (b0.equals(b1) && b1.equals(b2)) { scored.push({ start: c, score: 0 }); continue; }
      const d1 = b0.equals(b1) ? 0 : Math.max(0.002, Math.abs(b0.length - b1.length) / Math.max(1, b0.length));
      const d2 = b1.equals(b2) ? 0 : Math.max(0.002, Math.abs(b1.length - b2.length) / Math.max(1, b1.length));
      scored.push({ start: c, score: Math.min(d1, d2) * 10 + (d1 + d2) + 0.05 });
    }
    scored.sort((x, y) => y.score - x.score);
    const active = scored.filter(x => x.score > 0);
    const first = (active[0] ?? scored[0])?.start ?? 0.5;
    const second = active.find(x => Math.abs(x.start - first) >= 2.6)?.start;
    const half = Math.floor(totalFrames / 2);
    const singleSweepStart = Math.max(0.4, Math.min(first, Math.max(0.4, dur - PREVIEW.seconds - 0.1)));
    const [a1, a2] = second !== undefined ? [Math.min(first, second), Math.max(first, second)] : [singleSweepStart, singleSweepStart + 2.5];

    const ff = spawn(ffBin, [
      "-y", "-v", "error", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(PREVIEW.fps), "-i", "-",
      "-vf", `scale=${PREVIEW.width}:-2:flags=lanczos`, "-an",
      "-c:v", "libx264", "-preset", "fast", "-crf", "29", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4,
    ], { stdio: ["pipe", "ignore", "pipe"], env: toolEnv() });
    let ffErr = "";
    ff.stderr?.on("data", d => { ffErr += String(d); });

    const posterFrame = Math.min(totalFrames - 1, 38);
    for (let i = 0; i < totalFrames; i++) {
      const t = i < half ? a1 + i / PREVIEW.fps : a2 + (i - half) / PREVIEW.fps;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), Math.max(0, Math.min(dur - 0.05, t)));
      const jpg = await page.screenshot({ type: "jpeg", quality: 88 }) as Buffer;
      if (!ff.stdin!.write(jpg)) await new Promise<void>(r => ff.stdin!.once("drain", r));
      if (i === posterFrame) {
        const png = await page.screenshot({ type: "png" }) as Buffer;
        writeFileSync(tmpPng, png);
      }
    }
    ff.stdin!.end();
    await new Promise<void>((res, rej) => ff.on("close", c => c === 0 ? res() : rej(new Error(`ffmpeg exit ${c}: ${ffErr.slice(-300)}`))));

    run("ffmpeg", ["-y", "-v", "error", "-i", tmpPng, "-vf", `scale=${PREVIEW.width}:-2:flags=lanczos`, "-c:v", "libwebp", "-quality", "78", poster]);
  } finally {
    rmSync(tmpPng, { force: true });
    await page.close().catch(() => {});
  }

  log(`  ✓ ${style.id}: ${(statSync(mp4).size / 1024).toFixed(0)} KB clip, ${(statSync(poster).size / 1024).toFixed(0)} KB screenshot`);
  return { id: style.id, mp4, poster, contentHash: styleContentHash(style) };
}

export async function renderStylePreview(
  id: string,
  outDir: string,
  log: (s: string) => void = s => console.log(s),
  sharedCtx?: PreviewRenderContext,
): Promise<StylePreviewResult> {
  const style = loadArtStyle(id);
  if (style.explainerExample && hasExample(style.explainerExample)) {
    const ownCtx = sharedCtx ? null : await createPreviewRenderContext();
    try {
      return await renderExplainerExamplePreview(style, outDir, sharedCtx ?? ownCtx!, log);
    } finally {
      if (ownCtx) await ownCtx.close();
    }
  }

  const code = style.graphics === "code";
  if (code && !hasSample(id)) throw new Error(`style "${id}" is code-drawn but has no sample or example scene`);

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
    await visualsStage(pr);
  }
  await voiceStage(pr);
  composeStage(pr, true);
  renderStage(pr, true, { fps: PREVIEW.fps });

  mkdirSync(outDir, { recursive: true });
  const full = pr.p("out", `style-${id}.mp4`);
  const mp4 = join(outDir, `${id}.mp4`), poster = join(outDir, `${id}.webp`);
  run("ffmpeg", ["-y", "-v", "error", "-i", full, "-t", String(PREVIEW.seconds), "-vf", `scale=${PREVIEW.width}:-2:flags=lanczos,fps=${PREVIEW.fps}`, "-an",
    "-c:v", "libx264", "-preset", "veryslow", "-tune", "animation", "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
  run("ffmpeg", ["-y", "-v", "error", "-ss", "3.4", "-i", mp4, "-frames:v", "1", "-c:v", "libwebp", "-quality", "72", poster]);
  rmSync(scratch, { recursive: true, force: true });
  log(`  ✓ ${id}: ${(statSync(mp4).size / 1024).toFixed(0)} KB clip, ${(statSync(poster).size / 1024).toFixed(0)} KB poster`);
  return { id, mp4, poster, contentHash: styleContentHash(style) };
}

export interface PreviewCheck { ok: boolean; problems: string[]; metrics: { width: number; height: number; fps: number; seconds: number; frames: number; bytes: number; motion: number; duplicateShare: number; longestHold: number } }

/** Verify every rendered 5s / 24fps / 480p preview clip has live motion and no frozen hold. */
export function checkPreview(mp4: string, limits: { maxBytes?: number } = {}): PreviewCheck {
  const probe = JSON.parse(run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=width,height,r_frame_rate,nb_read_frames,duration", "-of", "json", mp4]).stdout).streams[0];
  const [n, d] = String(probe.r_frame_rate).split("/").map(Number);
  const fps = d ? n / d : n;
  const seconds = Number(probe.duration);
  const frames = Number(probe.nb_read_frames);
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
    if (diff < 0.02) { dup++; hold++; longest = Math.max(longest, hold); } else hold = 0;
  }
  const motion = count > 1 ? total / (count - 1) : 0;
  const bytes = statSync(mp4).size;
  const problems: string[] = [];
  if (probe.width !== PREVIEW.width) problems.push(`width is ${probe.width}, want ${PREVIEW.width}`);
  if (Math.abs(fps - PREVIEW.fps) > 0.01) problems.push(`${fps.toFixed(2)} fps, want ${PREVIEW.fps}`);
  if (Math.abs(seconds - PREVIEW.seconds) > 0.1) problems.push(`${seconds.toFixed(2)} s long, want ${PREVIEW.seconds}`);
  if (frames < PREVIEW.seconds * PREVIEW.fps - 2) problems.push(`only ${frames} frames`);
  const dupShare = count > 1 ? dup / (count - 1) : 0;
  if (motion < 0.03 || (motion < 0.12 && dupShare > 0.65)) problems.push(`looks static (average change ${motion.toFixed(2)})`);
  if (longest > PREVIEW.fps * 2.2) problems.push(`holds one picture for ${(longest / PREVIEW.fps).toFixed(1)} s`);
  if (limits.maxBytes && bytes > limits.maxBytes) problems.push(`${(bytes / 1024).toFixed(0)} KB is over the ${(limits.maxBytes / 1024).toFixed(0)} KB budget`);
  return { ok: !problems.length, problems, metrics: { width: probe.width, height: probe.height, fps, seconds, frames, bytes, motion: Math.round(motion * 100) / 100, duplicateShare: count > 1 ? Math.round((dup / (count - 1)) * 100) / 100 : 0, longestHold: longest } };
}
