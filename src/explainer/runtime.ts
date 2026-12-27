/**
 * Runtime validation and 480p/HD capture for generated explainer-video scenes.
 * Uses the upstream repo's static server and Playwright browser, but owns the
 * navigation timeouts and waits so heavy Three.js scenes can finish booting.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { ensureDir, log, round } from "../lib/util.ts";
import { resolveTool, toolEnv } from "../lib/runtime.ts";
import { importRepoModule, type RepoStyleRef } from "./repo.ts";


const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Poll for the stage globals instead of Playwright's waitForFunction so a JS
 * pageerror fails fast (and feeds the exact error back to the repair prompt).
 */
async function waitForStageReady(page: any, pageErrors: string[], timeoutMs: number, label = "stage"): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (pageErrors.length) throw new Error(`${label} JS error before READY: ${pageErrors.slice(0, 3).join(" | ")}`);
    try {
      const ready = await page.evaluate(() =>
        (window as any).READY === true &&
        typeof (window as any).seekTo === "function" &&
        typeof (window as any).__EXPLAINER_READCHECK__ === "function",
      );
      if (ready) return;
    } catch { /* page may still be navigating/module loading */ }
    await sleep(250);
  }
  const errs = pageErrors.length ? `: ${pageErrors[0]}` : "";
  throw new Error(`${label} did not become READY within ${Math.round(timeoutMs / 1000)}s${errs}`);
}

export interface ValidationIssue { message: string; fatal?: boolean }
export interface ValidationReport {
  passed: boolean;
  issues: string[];
  errors: string[];
  durations: Record<string, number>;
  aspects: Record<string, { passed: boolean; issues: string[]; minPixelStd: number; maxMotionDiff: number; textCount: number; duration: number }>;
}

export function extractHtml(raw: string): string {
  const text = String(raw ?? "");
  const fenced = [...text.matchAll(/```(?:html|HTML)?\s*\n?([\s\S]*?)```/g)].map(m => m[1].trim()).filter(Boolean);
  const withDoc = fenced.find(x => /<!doctype html>/i.test(x)) ?? fenced[0];
  const body = (withDoc ?? text).trim();
  const idx = body.search(/<!doctype html>/i);
  const start = idx >= 0 ? body.slice(idx) : body;
  const end = start.toLowerCase().lastIndexOf("</html>");
  return (end >= 0 ? start.slice(0, end + 7) : start).trim();
}

const COMMON_LOCAL_MODULES = new Set([
  "/core/runtime/stage.js",
  "/core/runtime/motion.js",
  "/core/runtime/cinema.js",
  "/core/runtime/physics.js",
  "/core/runtime/three-helpers.js",
  "/core/runtime/primitives.js",
  "/core/runtime/shaders.js",
  "/core/runtime/cinema-fx.js",
  "/core/runtime/sketch-fx.js",
  "/core/runtime/physical-world.js",
]);

/** Fast static lint for generated scene HTML. Returns problems (empty = OK). */
export function lintExplainerHtml(html: string, root?: string): string[] {
  const out: string[] = [];
  if (!html || html.trim().length < 500) out.push("HTML is empty or suspiciously short");
  if (!/<!doctype html>/i.test(html)) out.push("missing <!doctype html>");
  if (!/<\/html>\s*$/i.test(html)) out.push("document is truncated (missing closing </html>)");
  if (!/ExplainerStage/.test(html)) out.push("must import and use ExplainerStage from /core/runtime/stage.js");
  if (!/\bnew\s+ExplainerStage\s*\(/.test(html)) out.push("must construct new ExplainerStage({...})");
  if (!/\.start\s*\(/.test(html)) out.push("must call st.start((t, st) => { ... }) to drive frames deterministically");
  if (!/from\s+["']\/core\/runtime\/stage\.js["']/.test(html)) out.push("must import { ExplainerStage } from \"/core/runtime/stage.js\"");

  const noComments = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  if (/\bMath\.random\s*\(/.test(noComments)) out.push("must be deterministic (use createRng from /core/runtime/motion.js, never Math.random())");
  if (/\bDate\.now\s*\(|\bperformance\.now\s*\(|\bnew\s+Date\s*\(/.test(noComments)) out.push("must not read the clock (Date.now/performance.now/new Date)");
  if (/\bsetTimeout\s*\(|\bsetInterval\s*\(|requestAnimationFrame\s*\(/.test(noComments)) out.push("no timers/requestAnimationFrame (animate deterministically from t in st.start)");
  if (/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(noComments)) out.push("no network requests");
  if (/\beval\s*\(|new\s+Function\s*\(/.test(noComments)) out.push("no eval/new Function");
  const withoutXmlNamespaces = noComments.replace(/https?:\/\/www\.w3\.org\/[^"'\s>)]+/g, "");
  if (/https?:\/\/(?!127\.0\.0\.1|localhost)/i.test(withoutXmlNamespaces)) out.push("no external URLs/CDNs (self-contained local assets only)");
  if (/\bd3\b\s*[?.]/.test(noComments)) out.push("d3 is not loaded — do not reference d3");
  if (/\bst\.(?:W|H)\s*=(?!=)/.test(noComments)) out.push("do not assign to st.W or st.H; ExplainerStage owns the canvas size");
  if (/<canvas\b/i.test(noComments)) out.push("do not add a <canvas> element; ExplainerStage creates and owns #explainer-canvas (use st.ctx)");
  if (/getElementById\s*\(\s*["'](?:canvas|explainer-canvas)["']\s*\)|querySelector(?:All)?\s*\(\s*["']#?(?:explainer-)?canvas["']\s*\)/.test(noComments)) {
    out.push("do not select a canvas from the DOM; use st.ctx (and st.glContainer for WebGL)");
  }
  if (/\bst\.(?:drawText|drawChip|drawParagraph)\s*\(\s*\{/.test(noComments)) {
    out.push("wrong text helper call: st.drawText(text, x, y, opts) / st.drawChip(label, x, y, opts) / st.drawParagraph(text, x, y, maxW, lineH, opts) take positional arguments, not a single options object");
  }
  if (/\bbg\s*:\s*["'`](?:linear|radial|conic)-gradient/i.test(noComments) || /\.fillStyle\s*=\s*["'`](?:linear|radial|conic)-gradient/i.test(noComments)) {
    out.push("Canvas2D cannot use CSS gradient strings: constructor bg and ctx.fillStyle must be solid hex/rgb color strings; paint gradients with ctx.createLinearGradient/createRadialGradient + addColorStop and fillRect");
  }
  if (!/st\.domLayer/.test(noComments) && !/fillRect\s*\(|drawImage\s*\(|renderToStage\s*\(|\.render\s*\(/.test(noComments)) {
    out.push("no background/full-frame painting detected: ExplainerStage does not auto-fill the canvas; paint the background with ctx.fillStyle + ctx.fillRect(0,0,W,H) (or gradient/3D render) in st.start");
  }
  if (/createPhysicalWorld\s*\(/.test(noComments) && !/renderToStage\s*\(/.test(noComments) && !/renderer\.render\s*\(/.test(noComments)) {
    out.push("createPhysicalWorld world is never rendered: call world.renderToStage(stage) inside st.start (or attach world.renderer.domElement to st.glContainer and call world.renderer.render(world.scene, world.camera) every frame)");
  }
  if (/createThreeStage\s*\(/.test(noComments) && !/\.render\s*\(/.test(noComments)) {
    out.push("createThreeStage scene is never rendered: call the returned object's render() inside st.start every frame");
  }
  if (/new\s+THREE\.WebGLRenderer\s*\(/.test(noComments) && !/\.render\s*\(/.test(noComments)) {
    out.push("THREE.WebGLRenderer is created but never rendered: append renderer.domElement to st.glContainer and call renderer.render(scene, camera) inside st.start every frame");
  }

  const scripts = [...html.matchAll(/<script\b[^>]*type=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  if (!scripts.length) out.push("missing <script type=\"module\"> block");
  // Upstream demos map the bare package name "three" to the local module via an import map.
  const importMapImports = new Map<string, string>();
  for (const im of html.matchAll(/<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(im[1]);
      for (const [k, v] of Object.entries(parsed?.imports ?? {})) if (typeof v === "string") importMapImports.set(k, v);
    } catch { out.push("invalid import map JSON"); }
  }
  for (const [k, v] of importMapImports) {
    const okLocal = v.startsWith("/node_modules/three/") || v.startsWith("/core/runtime/");
    if (!okLocal) out.push(`import map entry "${k}" must point at /node_modules/three/... or /core/runtime/... (got ${v})`);
  }
  const importRe = /\bfrom\s+["']([^"']+)["']/g;
  const seenImports = new Set<string>();
  for (const m of html.matchAll(importRe)) {
    const spec = m[1];
    if (seenImports.has(spec)) continue;
    seenImports.add(spec);
    if (spec.startsWith("/styles/")) out.push(`do not import from ${spec}; use /core/runtime/* only`);
    else if (spec.startsWith("/node_modules/")) {
      if (root) {
        const f = normalize(join(root, spec));
        if (!existsSync(f)) out.push(`missing local module: ${spec}`);
      }
    } else if (spec.startsWith("/core/runtime/")) {
      if (!COMMON_LOCAL_MODULES.has(spec) && root) {
        const f = normalize(join(root, spec));
        if (!existsSync(f)) out.push(`missing local module: ${spec}`);
      }
    } else if (spec.startsWith(".") || spec.startsWith("/")) {
      out.push(`unsupported import "${spec}" (use /core/runtime/* only)`);
    } else if (importMapImports.has(spec)) {
      // Bare package import resolved through a validated local import map entry.
    } else {
      // Bare package imports (e.g. "three") are invalid inside the browser without an import map.
      out.push(`bare module import "${spec}" is not available; add an importmap mapping it to /node_modules/three/build/three.module.js or use /core/runtime/*`);
    }
  }
  // The stage 2D context (st.ctx or its usual `ctx` alias) must not draw visible text directly:
  // readcheck only registers boxes drawn via st.drawText/drawParagraph/drawChip/drawCaptions.
  // Off-screen texture canvases with their own variable are allowed (the upstream demo uses one).
  const fillCount = (noComments.match(/\b(?:st\.)?ctx\.fillText\s*\(/g) ?? []).length;
  if (fillCount) {
    const firstIdx = noComments.search(/\b(?:st\.)?ctx\.fillText\s*\(/);
    const firstLine = noComments.slice(0, firstIdx).split("\n").length;
    out.push(`found ${fillCount} raw ctx.fillText call(s) (first near line ${firstLine}) — do not draw visible text on the stage context with raw ctx.fillText; use st.drawText/drawParagraph/drawChip/drawCaptions so readcheck can register boxes`);
  }
  // Three.js constants must be namespaced (`THREE.RGBAFormat`) or explicitly imported/destructured.
  const THREE_CONSTS = [
    "RGBAFormat", "RGBFormat", "RedFormat", "AlphaFormat", "DepthFormat",
    "LinearFilter", "NearestFilter", "LinearMipmapLinearFilter",
    "ClampToEdgeWrapping", "RepeatWrapping", "MirroredRepeatWrapping",
    "DoubleSide", "FrontSide", "BackSide",
    "SRGBColorSpace", "LinearSRGBColorSpace", "ACESFilmicToneMapping", "NoToneMapping",
    "PCFSoftShadowMap", "BasicShadowMap", "AdditiveBlending", "NormalBlending", "MultiplyBlending",
    "EquirectangularReflectionMapping",
  ];
  const bareThree = THREE_CONSTS.filter(name => {
    if (!new RegExp(`(^|[^.\\w$])${name}\\b`).test(noComments)) return false;
    if (new RegExp(`(?:const|let|var|function)\\s+${name}\\b`).test(noComments)) return false;
    if (new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(noComments)) return false;
    if (new RegExp(`(?:const|let|var)\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*=\\s*THREE\\b`).test(noComments)) return false;
    return true;
  });
  if (bareThree.length) out.push(`Three.js constant(s) used without namespace: ${bareThree.join(", ")}; write THREE.${bareThree[0]} (or destructure from THREE)`);
  return out;
}

/** Validate a generated scene in headless Chrome on both aspects. */
export async function validateExplainerScene(o: {
  root: string;
  targetAbs: string;
  aspects?: ("16:9" | "9:16")[];
  samples?: number;
  duration?: number;
  timeoutMs?: number;
}): Promise<ValidationReport> {
  const aspects = o.aspects ?? ["16:9", "9:16"];
  const samples = o.samples ?? 6;
  const timeoutMs = o.timeoutMs ?? 120_000;
  const serverMod = await importRepoModule<any>(o.root, "core/render/server.mjs");
  const browserMod = await importRepoModule<any>(o.root, "core/render/browser.mjs");
  const srv = await serverMod.startStaticServer({ rootDir: o.root });
  const browser = await browserMod.launchHeadlessBrowser();
  const rel = normalize(o.targetAbs).slice(normalize(o.root).length).replace(/\\/g, "/").replace(/^\/+/, "");
  const report: ValidationReport = { passed: true, issues: [], errors: [], durations: {}, aspects: {} };
  try {
    for (const aspect of aspects) {
      const baseW = aspect === "9:16" ? 1080 : 1920;
      const baseH = aspect === "9:16" ? 1920 : 1080;
      const context = await browser.newContext({ viewport: { width: baseW, height: baseH }, deviceScaleFactor: 0.5 });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on("pageerror", (e: Error) => pageErrors.push(e.message));
      page.on("console", (m: any) => { if (m.type() === "error") consoleErrors.push(m.text()); });
      page.on("requestfailed", (r: any) => {
        const u = r.url?.() ?? "";
        if (!/favicon/.test(u)) pageErrors.push(`request failed: ${u} (${r.failure()?.errorText ?? "error"})`);
      });
      const issues: string[] = [];
      let duration = o.duration ?? 0;
      try {
        const url = `${srv.baseUrl}/${rel}?aspect=${encodeURIComponent(aspect)}&capture=1`;
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
        await waitForStageReady(page, pageErrors, timeoutMs, aspect);
        const meta = await page.evaluate(() => ({
          duration: Number((window as any).DUR ?? (window as any).EXPLAINER_META?.duration ?? 0),
          width: (window as any).EXPLAINER_META?.aspect ?? "",
        }));
        if (!duration) duration = Number(o.duration ?? meta.duration ?? 0);
        if (!(duration > 0)) issues.push("stage did not report a positive duration");
        const snapSizes: number[] = [];
        const shotTimes: number[] = [];
        const seenCollisions = new Set<string>();
        const instTexts = new Set<string>();
        for (let i = 0; i < samples; i++) {
          const t = round(((i + 0.45) / samples) * Math.max(0.1, duration), 2);
          const snap = await page.evaluate((sec: number) => (window as any).__EXPLAINER_READCHECK__(sec), t);
          const edgePad = 10;
          for (const box of snap.texts ?? []) {
            instTexts.add(box.text);
            if (box.alpha < 0.4) continue;
            if (box.x0 < edgePad || box.x1 > snap.width - edgePad || box.y0 < edgePad || box.y1 > snap.height - edgePad) {
              issues.push(`[t=${t}s ${aspect}] text out of frame bounds: "${String(box.text).slice(0, 36)}" (${box.x0},${box.y0})-(${box.x1},${box.y1}) vs ${snap.width}x${snap.height}`);
            }
          }
          const texts = (snap.texts ?? []).filter((b: any) => b.alpha >= 0.5);
          for (let a = 0; a < texts.length; a++) {
            for (let b = a + 1; b < texts.length; b++) {
              const ta = texts[a], tb = texts[b];
              if (ta.role === "stamp" || tb.role === "stamp") continue;
              const ix0 = Math.max(ta.x0, tb.x0), iy0 = Math.max(ta.y0, tb.y0);
              const ix1 = Math.min(ta.x1, tb.x1), iy1 = Math.min(ta.y1, tb.y1);
              const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
              if (!inter) continue;
              const areaA = Math.max(1, (ta.x1 - ta.x0) * (ta.y1 - ta.y0));
              const areaB = Math.max(1, (tb.x1 - tb.x0) * (tb.y1 - tb.y0));
              const ratio = inter / Math.min(areaA, areaB);
              if (ratio > 0.32) {
                const key = `${aspect}:${String(ta.text).slice(0, 24)}|${String(tb.text).slice(0, 24)}`;
                if (!seenCollisions.has(key)) {
                  seenCollisions.add(key);
                  issues.push(`[t=${t}s ${aspect}] text collision (${Math.round(ratio * 100)}%): "${String(ta.text).slice(0, 24)}" overlaps "${String(tb.text).slice(0, 24)}"`);
                }
              }
            }
          }
          // Caption-band chip collision guard: non-caption chips/badges must never overlap bottom captions.
          const capBandY = snap.height - (aspect === "9:16" ? 210 : 155);
          for (const box of texts) {
            if (box.role === "caption" || box.role === "stamp") continue;
            if (box.role === "chip" && box.y1 > capBandY) {
              const key = `chip-cap:${aspect}:${String(box.text).slice(0, 24)}`;
              if (!seenCollisions.has(key)) {
                seenCollisions.add(key);
                issues.push(`[t=${t}s ${aspect}] chip/badge "${String(box.text).slice(0, 24)}" enters bottom caption band (y1=${Math.round(box.y1)} > ${capBandY}); move section/example chips directly under the headline`);
              }
            }
          }
          if (i === 0 || i === Math.floor(samples / 2) || i === samples - 1) {
            await page.evaluate((sec: number) => (window as any).seekTo(sec), t);
            const shot = await page.screenshot({ type: "jpeg", quality: 75 }) as Buffer;
            snapSizes.push(shot.length);
            shotTimes.push(t);
            if (shot.length < 3500) issues.push(`[t=${t}s ${aspect}] frame looks blank/empty (${shot.length} bytes)`);
          }
        }
        // pixel variance / motion delta + mid-video ground-polarity style-drift check via Python PIL+numpy
        const stats = await checkMotionStats(o.root, page, duration);
        if (stats.minStd < 3.5) issues.push(`[${aspect}] blank or near-uniform frame detected (pixel std=${stats.minStd.toFixed(2)})`);
        if (stats.maxDiff < 0.8) issues.push(`[${aspect}] frozen/static output detected across timeline (motion diff=${stats.maxDiff.toFixed(2)})`);
        if (stats.cornerSwing > 110) {
          issues.push(`[${aspect}] mid-video ground-tone shift detected (corner luminance swing=${stats.cornerSwing.toFixed(0)}); keep one locked background polarity and style across all shots`);
        }
        if (stats.detail < 2.5 && stats.edgeFrac < 0.05) {
          issues.push(`[${aspect}] scene looks too empty/sparse (detail=${stats.detail.toFixed(2)}, edgeFrac=${stats.edgeFrac.toFixed(3)}); fill the frame with the style's signature background, large hero object/panel (55-85% of safe area), labels and layered detail`);
        }
        if (instTexts.size < 3) {
          issues.push(`[${aspect}] only ${instTexts.size} distinct on-screen text item(s); add a large topic headline plus style labels/chips and captions via st.drawText/st.drawChip/st.drawCaptions so the scene reads clearly`);
        }
        if (pageErrors.length) issues.push(...pageErrors.slice(0, 5).map(m => `JS pageerror: ${m}`));
        if (consoleErrors.length) issues.push(...consoleErrors.slice(0, 5).map(m => `console.error: ${m}`));
        const dedup = [...new Set(issues)];
        const passed = dedup.length === 0;
        if (!passed) report.passed = false;
        report.aspects[aspect] = {
          passed, issues: dedup,
          minPixelStd: Number(stats.minStd.toFixed(2)), maxMotionDiff: Number(stats.maxDiff.toFixed(2)),
          textCount: instTexts.size, duration,
        };
        report.durations[aspect] = duration;
        report.issues.push(...dedup);
      } catch (e: any) {
        const errs = pageErrors.length ? ` | JS errors: ${pageErrors.slice(0, 3).join(" ; ")}` : "";
        const msg = `[${aspect}] runtime validation failed: ${String(e?.message ?? e).slice(0, 300)}${errs}`;
        report.passed = false;
        report.issues.push(msg);
        report.aspects[aspect] = { passed: false, issues: [msg], minPixelStd: 0, maxMotionDiff: 0, textCount: 0, duration };
      } finally {
        await context.close().catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
    await srv.close().catch(() => {});
  }
  report.errors = report.issues.slice(0, 12);
  return report;
}

async function checkMotionStats(root: string, page: any, duration: number): Promise<{ minStd: number; maxDiff: number; detail: number; edgeFrac: number; cornerSwing: number }> {
  // Take the frames in the page context and compare pixel data/grayscale via Python if available.
  const times = [0.08, duration * 0.5, Math.max(0.1, duration - 0.12)];
  const bufs: Buffer[] = [];
  for (const t of times) {
    await page.evaluate((sec: number) => (window as any).seekTo(sec), t);
    bufs.push(await page.screenshot({ type: "jpeg", quality: 70 }) as Buffer);
  }
  const dir = join(tmpdir(), `explainer-stats-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  try {
    const paths: string[] = [];
    for (let i = 0; i < bufs.length; i++) {
      const p = join(dir, `f${i}.jpg`);
      writeFileSync(p, bufs[i]);
      paths.push(p);
    }
    const serverMod = await importRepoModule<any>(root, "core/render/server.mjs");
    const python = serverMod.resolvePythonBin({ imaging: true });
    const py = `import json, sys\nimport numpy as np\nfrom PIL import Image\narrs=[np.asarray(Image.open(p).convert("L").resize((320,180)),dtype=np.float32) for p in sys.argv[1:]]\nstds=[float(a.std()) for a in arrs]\ndiffs=[float(np.abs(arrs[i+1]-arrs[i]).mean()) for i in range(len(arrs)-1)] if len(arrs)>1 else [10.0]\ncorners=[float(np.mean([a[2:18,2:18].mean(),a[2:18,-18:-2].mean(),a[-18:-2,2:18].mean(),a[-18:-2,-18:-2].mean()])) for a in arrs]\ncornerSwing=float(max(corners)-min(corners)) if len(corners)>1 else 0.0\ndetails=[]; edges=[]\nfor a in arrs:\n gx=np.diff(a,axis=1); gy=np.diff(a,axis=0); g=np.sqrt(gx[0:gy.shape[0], 0:gy.shape[1]]**2 + gy[0:gy.shape[0], 0:gx.shape[1]]**2)\n details.append(float(g.mean())); edges.append(float((g>8).mean()))\nprint(json.dumps({"minStd":min(stds) if stds else 0.0,"maxDiff":max(diffs) if diffs else 0.0,"detail":max(details) if details else 0.0,"edgeFrac":max(edges) if edges else 0.0,"cornerSwing":cornerSwing}))`;
    const out = await new Promise<string>((resolve, reject) => {
      const p = spawn(python, ["-c", py, ...paths], { env: toolEnv() });
      let so = "", se = "";
      p.stdout.on("data", d => so += d);
      p.stderr.on("data", d => se += d);
      p.on("error", reject);
      p.on("close", c => c === 0 ? resolve(so.trim()) : reject(new Error(`python stats failed: ${se.slice(0, 200)}`)));
    });
    const j = JSON.parse(out);
    return {
      minStd: Number(j.minStd ?? 0),
      maxDiff: Number(j.maxDiff ?? 0),
      detail: Number(j.detail ?? 10),
      edgeFrac: Number(j.edgeFrac ?? 0.2),
      cornerSwing: Number(j.cornerSwing ?? 0),
    };
  } catch {
    // Fallback: byte-size delta if imaging stack is unavailable.
    return { minStd: 10, maxDiff: bufs.some((b, i) => i > 0 && !b.equals(bufs[0])) ? 10 : 0, detail: 10, edgeFrac: 0.2, cornerSwing: 0 };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface RenderSceneResult {
  outMp4: string;
  duration: number;
  frames: number;
  fps: number;
  width: number;
  height: number;
  meta: { duration: number; id: string; title: string };
}

/**
 * Capture a staged scene to H.264 MP4 with our own long-timeout Playwright driver.
 * Default output is exact 480p-class test video (854x480 landscape / 480x854 portrait)
 * when scale is 0.5; pass scale 1 for full 1080p (1920x1080 / 1080x1920).
 */
export async function renderExplainerScene(o: {
  root: string;
  targetAbs: string;
  aspect?: "16:9" | "9:16";
  fps?: number;
  duration: number;
  startTime?: number;
  scale?: number;
  /** Exact output dimensions; defaults to 854x480 / 480x854 for scale<=0.6, else 1920x1080 / 1080x1920. */
  outWidth?: number;
  outHeight?: number;
  outMp4: string;
  audioPath?: string | null;
  crf?: number;
  timeoutMs?: number;
  onProgress?: (frame: number, total: number) => void;
}): Promise<RenderSceneResult> {
  const root = o.root;
  const aspect = o.aspect ?? "16:9";
  const fps = o.fps ?? 24;
  const duration = Math.max(0.2, Number(o.duration));
  const startTime = o.startTime ?? 0;
  const scale = o.scale ?? 0.5;
  const baseW = aspect === "9:16" ? 1080 : 1920;
  const baseH = aspect === "9:16" ? 1920 : 1080;
  const outW = o.outWidth ?? (scale <= 0.6 ? (aspect === "9:16" ? 480 : 854) : baseW);
  const outH = o.outHeight ?? (scale <= 0.6 ? (aspect === "9:16" ? 854 : 480) : baseH);
  const timeoutMs = o.timeoutMs ?? 180_000;
  const outMp4 = o.outMp4;
  ensureDir(dirname(outMp4));

  const serverMod = await importRepoModule<any>(root, "core/render/server.mjs");
  const browserMod = await importRepoModule<any>(root, "core/render/browser.mjs");
  const srv = await serverMod.startStaticServer({ rootDir: root });
  const browser = await browserMod.launchHeadlessBrowser();
  const rel = normalize(o.targetAbs).slice(normalize(root).length).replace(/\\/g, "/").replace(/^\/+/, "");
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const ffBin = resolveTool("ffmpeg");
  const errors: string[] = [];
  let framesDir = "";
  try {
    const context = await browser.newContext({ viewport: { width: baseW, height: baseH }, deviceScaleFactor: scale });
    const page = await context.newPage();
    page.on("pageerror", (e: Error) => errors.push(e.message));
    const url = `${srv.baseUrl}/${rel}?aspect=${encodeURIComponent(aspect)}&capture=1`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await waitForStageReady(page, errors, timeoutMs, "render");
    const pageMeta = await page.evaluate(() => ({
      duration: Number((window as any).DUR ?? (window as any).EXPLAINER_META?.duration ?? 0),
      id: String((window as any).EXPLAINER_META?.id ?? "explainer"),
      title: String((window as any).EXPLAINER_META?.title ?? ""),
    }));

    const hasAudio = Boolean(o.audioPath && existsSync(o.audioPath));
    // Hosting that caps threads per account cannot run Chrome and ffmpeg together: there, keep every frame on
    // disk, close Chrome, then encode.
    const onDisk = process.env.STUDIO_RENDER_ON_DISK === "1";
    if (onDisk) framesDir = mkdtempSync(join(dirname(outMp4), ".frames-"));
    const encoder = () => {
      const ff = spawn(ffBin, [
        "-y", "-v", "error",
        ...(onDisk ? ["-framerate", String(fps), "-i", join(framesDir, "%06d.jpg")] : ["-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(fps), "-i", "-"]),
        ...(hasAudio ? ["-i", o.audioPath!] : []),
        "-vf", `scale=${outW}:${outH}:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
        "-c:v", "libx264", "-preset", "fast", "-crf", String(o.crf ?? 20), "-pix_fmt", "yuv420p",
        ...(onDisk ? ["-threads", "2", "-filter_threads", "1"] : []),
        "-movflags", "+faststart",
        ...(hasAudio ? ["-c:a", "aac", "-b:a", "160k", "-shortest"] : ["-an"]),
        "-t", String(duration),
        outMp4,
      ], { stdio: ["pipe", "ignore", "pipe"], env: toolEnv() });
      let ffErr = "";
      ff.stderr?.on("data", d => { ffErr += String(d); });
      const done = new Promise<void>((resolve, reject) => {
        ff.on("error", reject);
        ff.on("close", code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${ffErr.slice(-400)}`)));
      });
      return { ff, done };
    };
    const live = onDisk ? null : encoder();

    const logEvery = Math.max(1, Math.floor(totalFrames / 6));
    for (let i = 0; i < totalFrames; i++) {
      const t = Math.min(Math.max(0, duration - 0.001), i / fps);
      await page.evaluate((sec: number) => (window as any).seekTo(sec), startTime + t);
      const jpg = await page.screenshot({ type: "jpeg", quality: 92 }) as Buffer;
      if (!live) writeFileSync(join(framesDir, `${String(i).padStart(6, "0")}.jpg`), jpg);
      else if (!live.ff.stdin!.write(jpg)) await new Promise<void>(r => live.ff.stdin!.once("drain", r));
      if (i > 0 && i % logEvery === 0) o.onProgress?.(i, totalFrames);
    }
    if (live) {
      live.ff.stdin!.end();
      await live.done;
    } else {
      await browser.close();
      await encoder().done;
    }
    if (errors.length) log.warn(`render saw ${errors.length} runtime error(s): ${errors.slice(0, 2).join(" | ")}`);
    await context.close().catch(() => {});
    return {
      outMp4, duration, frames: totalFrames, fps, width: outW, height: outH,
      meta: { duration: pageMeta.duration, id: pageMeta.id, title: pageMeta.title },
    };
  } finally {
    await browser.close().catch(() => {});
    await srv.close().catch(() => {});
    if (framesDir) rmSync(framesDir, { recursive: true, force: true });
  }
}

/** Capture a single poster frame at time t as PNG. */
export async function capturePoster(o: { root: string; targetAbs: string; aspect?: "16:9" | "9:16"; time: number; outPng: string; timeoutMs?: number; scale?: number }): Promise<string> {
  const serverMod = await importRepoModule<any>(o.root, "core/render/server.mjs");
  const browserMod = await importRepoModule<any>(o.root, "core/render/browser.mjs");
  const srv = await serverMod.startStaticServer({ rootDir: o.root });
  const browser = await browserMod.launchHeadlessBrowser();
  const aspect = o.aspect ?? "16:9";
  const baseW = aspect === "9:16" ? 1080 : 1920;
  const baseH = aspect === "9:16" ? 1920 : 1080;
  const rel = normalize(o.targetAbs).slice(normalize(o.root).length).replace(/\\/g, "/").replace(/^\/+/, "");
  try {
    const context = await browser.newContext({ viewport: { width: baseW, height: baseH }, deviceScaleFactor: o.scale ?? 0.5 });
    const page = await context.newPage();
    const posterErrors: string[] = [];
    page.on("pageerror", (e: Error) => posterErrors.push(e.message));
    await page.goto(`${srv.baseUrl}/${rel}?aspect=${encodeURIComponent(aspect)}&capture=1`, { waitUntil: "domcontentloaded", timeout: o.timeoutMs ?? 180_000 });
    await waitForStageReady(page, posterErrors, o.timeoutMs ?? 180_000, "poster");
    await page.evaluate((t: number) => (window as any).seekTo(t), o.time);
    const png = await page.screenshot({ type: "png" }) as Buffer;
    ensureDir(dirname(o.outPng));
    writeFileSync(o.outPng, png);
    await context.close().catch(() => {});
    return o.outPng;
  } finally {
    await browser.close().catch(() => {});
    await srv.close().catch(() => {});
  }
}
