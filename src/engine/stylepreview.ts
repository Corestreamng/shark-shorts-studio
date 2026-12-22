/**
 * Catalog previews: one 5-second, 24 fps, 480p clip and one WebP screenshot per style,
 * rendered deterministically from the upstream explainer-video style demo using the
 * wrapper's long-timeout browser/runtime plumbing.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { resolveTool, toolEnv } from "../lib/runtime.ts";
import { ROOT, run } from "../lib/util.ts";
import { hashOf } from "./hash.ts";
import { explainerRoot, importRepoModule, repoStyle, requireExplainerRoot } from "../explainer/repo.ts";
import { loadArtStyle, type ArtStyle } from "../styles.ts";

/** Bump when sample capture or encoding parameters change. */
export const PREVIEW_VERSION = 5;
export const PREVIEW = { width: 480, seconds: 5, fps: 24 } as const;

export const samplePath = (id: string, file: "graphic.html" | "graphic.js") => join(ROOT, "styles", "samples", id, file);
export const hasSample = (id: string) => existsSync(samplePath(id, "graphic.html")) && existsSync(samplePath(id, "graphic.js"));
export const examplePath = (id: string) => join(explainerRoot(), "styles", id, "demo", "index.html");
export const hasExample = (id: string) => existsSync(examplePath(id));

/** What a preview depends on: the style definition and its upstream demo/guide. */
export function styleContentHash(style: ArtStyle): string {
  const ex = style.explainerExample;
  const ref = ex ? repoStyle(explainerRoot(), ex) : null;
  return hashOf({
    v: PREVIEW_VERSION,
    style,
    demo: ref && existsSync(ref.demoPath) ? readFileSync(ref.demoPath, "utf8") : null,
    doc: ref && existsSync(ref.styleDocPath) ? readFileSync(ref.styleDocPath, "utf8") : null,
  }).slice(0, 16);
}

export interface StylePreviewResult { id: string; mp4: string; poster: string; contentHash: string }
export interface PreviewRenderContext { baseUrl: string; browser: any; close(): Promise<void> }

export async function createPreviewRenderContext(): Promise<PreviewRenderContext> {
  const root = requireExplainerRoot();
  const serverMod = await importRepoModule<any>(root, "core/render/server.mjs");
  const browserMod = await importRepoModule<any>(root, "core/render/browser.mjs");
  const srv = await serverMod.startStaticServer({ rootDir: root });
  const browser = await browserMod.launchHeadlessBrowser();
  return {
    baseUrl: srv.baseUrl,
    browser,
    async close() {
      await browser.close().catch(() => {});
      await srv.close().catch(() => {});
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

  const page = await ctx.browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.5 });
  const ffBin = resolveTool("ffmpeg");
  try {
    await page.goto(`${ctx.baseUrl}/styles/${ex}/demo/index.html?aspect=9:16&capture=1`, { waitUntil: "domcontentloaded", timeout: 300_000 });
    await page.waitForFunction(() => (window as any).READY === true && typeof (window as any).seekTo === "function", null, { timeout: 300_000, polling: 500 });
    const dur = Number(await page.evaluate(() => (window as any).DUR || (window as any).EXPLAINER_META?.duration || 15));

    const totalFrames = PREVIEW.seconds * PREVIEW.fps; // 120 frames
    const candidates: number[] = [];
    const maxStart = Math.max(0.4, Math.min(dur - 2.6, dur * 0.76));
    const probes = 8;
    for (let k = 0; k < probes; k++) {
      candidates.push(Math.round((0.4 + ((maxStart - 0.4) * k) / Math.max(1, probes - 1)) * 10) / 10);
    }
    const scored: { start: number; score: number }[] = [];
    for (const c of candidates) {
      await page.evaluate((sec: number) => (window as any).seekTo(sec), c);
      const b0 = await page.screenshot({ type: "png", timeout: 120_000 }) as Buffer;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), Math.min(dur - 0.05, c + 0.65));
      const b1 = await page.screenshot({ type: "png", timeout: 120_000 }) as Buffer;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), Math.min(dur - 0.05, c + 1.55));
      const b2 = await page.screenshot({ type: "png", timeout: 120_000 }) as Buffer;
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
    const ffDone = new Promise<void>((resolve, reject) => {
      ff.on("error", reject);
      ff.on("close", code => code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}: ${ffErr.slice(-300)}`)));
    });

    const posterFrame = Math.min(totalFrames - 1, 38);
    for (let i = 0; i < totalFrames; i++) {
      const t = i < half ? a1 + i / PREVIEW.fps : a2 + (i - half) / PREVIEW.fps;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), Math.max(0, Math.min(dur - 0.05, t)));
      const jpg = await page.screenshot({ type: "jpeg", quality: 88, timeout: 120_000 }) as Buffer;
      if (!ff.stdin!.write(jpg)) await new Promise<void>(r => ff.stdin!.once("drain", r));
      if (i === posterFrame) {
        const png = await page.screenshot({ type: "png", timeout: 120_000 }) as Buffer;
        writeFileSync(tmpPng, png);
      }
    }
    ff.stdin!.end();
    await ffDone;

    run("ffmpeg", ["-y", "-v", "error", "-i", tmpPng, "-vf", `scale=${PREVIEW.width}:-2:flags=lanczos`, "-c:v", "libwebp", "-quality", "78", poster]);
  } finally {
    rmSync(tmpPng, { force: true });
    await page.close().catch(() => {});
  }

  log(`  ✓ ${style.id}: ${(statSync(mp4).size / 1024).toFixed(0)} KB clip, ${(statSync(poster).size / 1024).toFixed(0)} KB screenshot`);
  return { id: style.id, mp4, poster, contentHash: styleContentHash(style) };
}

function proceduralPreviewHtml(style: ArtStyle): string {
  const th = style.theme;
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const cat = esc(String(style.catalog?.category ?? "style").replace(/-/g, " ").toUpperCase());
  const label = esc(style.label);
  const blurb = esc(style.blurb.slice(0, 120));
  const sw = (style.swatch?.length ? style.swatch : [th.ground, th.ink, th.accent, th.accent2]).slice(0, 4);
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:${th.ground};color:${th.ink};font-family:Inter,system-ui,sans-serif;}
  canvas{position:absolute;inset:0;width:1080px;height:1920px;}
  .hud{position:absolute;left:76px;right:76px;bottom:180px;display:flex;flex-direction:column;gap:22px;}
  .pill{display:inline-block;align-self:flex-start;padding:12px 24px;border-radius:999px;background:${th.accent};color:${th.ground};font-weight:800;font-size:28px;letter-spacing:2px;}
  h1{margin:0;font-size:84px;line-height:1.05;font-weight:900;letter-spacing:-1px;}
  p{margin:0;font-size:36px;line-height:1.35;opacity:.85;}
  .sw{display:flex;gap:18px;margin-top:8px;}
  .dot{width:46px;height:46px;border-radius:50%;border:3px solid ${th.ink}44;}
</style></head>
<body>
<canvas id="c" width="1080" height="1920"></canvas>
<div class="hud">
  <span class="pill">${cat}</span>
  <h1>${label}</h1>
  <p>${blurb}</p>
  <div class="sw">${sw.map(c => `<div class="dot" style="background:${c}"></div>`).join("")}</div>
</div>
<script>
const c = document.getElementById('c'), ctx = c.getContext('2d');
const W = 1080, H = 1920;
const ground = ${JSON.stringify(th.ground)}, ink = ${JSON.stringify(th.ink)}, accent = ${JSON.stringify(th.accent)}, accent2 = ${JSON.stringify(th.accent2)};
function draw(t) {
  ctx.fillStyle = ground; ctx.fillRect(0, 0, W, H);
  // Subtle grid
  ctx.strokeStyle = ink + '16'; ctx.lineWidth = 2;
  const off = (t * 48) % 90;
  for (let x = -90 + off; x < W + 90; x += 90) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = -90 + off; y < H + 90; y += 90) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // Animated focal diagram geometry
  const cx = W / 2, cy = 760;
  for (let i = 0; i < 6; i++) {
    const ang = t * 0.9 + (i * Math.PI * 2) / 6;
    const r = 210 + Math.sin(t * 2 + i) * 38;
    const px = cx + Math.cos(ang) * r, py = cy + Math.sin(ang) * r;
    ctx.strokeStyle = i % 2 ? accent : accent2; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = i % 2 ? accent : accent2;
    ctx.beginPath(); ctx.arc(px, py, 28 + Math.sin(t * 3 + i) * 8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = accent; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(cx, cy, 120 + Math.sin(t * 2.2) * 14, t * 1.4, t * 1.4 + Math.PI * 1.45); ctx.stroke();
  ctx.strokeStyle = accent2; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(cx, cy, 310 + Math.cos(t * 1.5) * 16, -t * 0.8, -t * 0.8 + Math.PI * 1.2); ctx.stroke();
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.arc(cx, cy, 36, 0, Math.PI * 2); ctx.fill();
  // Progress bar at top
  ctx.fillStyle = ink + '28'; ctx.fillRect(76, 110, W - 152, 12);
  ctx.fillStyle = accent; ctx.fillRect(76, 110, (W - 152) * Math.min(1, t / 5), 12);
}
window.seekTo = (s) => draw(s);
window.DUR = 5;
draw(0);
window.READY = true;
</script></body></html>`;
}

async function renderProceduralStylePreview(
  style: ArtStyle,
  outDir: string,
  ctx: PreviewRenderContext,
  log: (s: string) => void,
): Promise<StylePreviewResult> {
  mkdirSync(outDir, { recursive: true });
  const mp4 = join(outDir, `${style.id}.mp4`);
  const poster = join(outDir, `${style.id}.webp`);
  const tmpPng = join(outDir, `_poster_${style.id}.png`);
  const page = await ctx.browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.5 });
  const ffBin = resolveTool("ffmpeg");
  try {
    await page.setContent(proceduralPreviewHtml(style), { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => (window as any).READY === true, null, { timeout: 30_000 });
    const totalFrames = PREVIEW.seconds * PREVIEW.fps;
    const ff = spawn(ffBin, [
      "-y", "-v", "error", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(PREVIEW.fps), "-i", "-",
      "-vf", `scale=${PREVIEW.width}:-2:flags=lanczos`, "-an",
      "-c:v", "libx264", "-preset", "fast", "-crf", "29", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4,
    ], { stdio: ["pipe", "ignore", "pipe"], env: toolEnv() });
    let ffErr = "";
    ff.stderr?.on("data", d => { ffErr += String(d); });
    const ffDone = new Promise<void>((resolve, reject) => {
      ff.on("error", reject);
      ff.on("close", code => code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}: ${ffErr.slice(-300)}`)));
    });
    const posterFrame = Math.min(totalFrames - 1, 38);
    for (let i = 0; i < totalFrames; i++) {
      const t = i / PREVIEW.fps;
      await page.evaluate((sec: number) => (window as any).seekTo(sec), t);
      const jpg = await page.screenshot({ type: "jpeg", quality: 88, timeout: 120_000 }) as Buffer;
      if (!ff.stdin!.write(jpg)) await new Promise<void>(r => ff.stdin!.once("drain", r));
      if (i === posterFrame) {
        const png = await page.screenshot({ type: "png", timeout: 120_000 }) as Buffer;
        writeFileSync(tmpPng, png);
      }
    }
    ff.stdin!.end();
    await ffDone;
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
  const ownCtx = sharedCtx ? null : await createPreviewRenderContext();
  try {
    if (style.explainerExample && hasExample(style.explainerExample)) {
      return await renderExplainerExamplePreview(style, outDir, sharedCtx ?? ownCtx!, log);
    }
    return await renderProceduralStylePreview(style, outDir, sharedCtx ?? ownCtx!, log);
  } finally {
    if (ownCtx) await ownCtx.close();
  }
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
