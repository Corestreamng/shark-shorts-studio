/**
 * Local API for the Flutter studio. Zero dependencies.
 *   npm run serve            → http://127.0.0.1:8787 (this machine only)
 *   npm run serve -- --lan   → reachable from your phone on the same Wi-Fi
 * Every /api call needs the token printed at startup (Authorization: Bearer …). Media and downloads, which
 * cannot send headers, use an expiring signature for that one path instead (?s=…, lib/signed.ts).
 * If app/build/web exists it is served at "/", so the phone can simply open the printed URL.
 */
import { validSignature } from "./lib/signed.ts";
import { bundleEntries, bundleName, downloadSize, listDownloads, writeZip } from "./engine/downloads.ts";
import { pageOf, videoState } from "./engine/list.ts";
import { editPublishKit } from "./pipeline/meta.ts";
import { keepPrevious, picturePrompts, picturesView, previewPath, stillPath, undoPicture } from "./engine/pictures.ts";
import { addNote, deleteNote, setNoteDone } from "./engine/notes.ts";
import { graphicPath } from "./pipeline/graphics.ts";
import { cachedPreview, previewFile } from "./engine/preview.ts";
import { checklistFor } from "./engine/checklist.ts";
import { CLI_NAME, cliInstall, cliRemove, cliStatus } from "./lib/cli-install.ts";
import { toolEnv } from "./lib/runtime.ts";
import { kokoroFiles } from "./lib/paths.ts";
import { allVoices } from "./providers/tts.ts";
import { piperVoiceDirs } from "./lib/paths.ts";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";
import { spawn, type ChildProcess } from "node:child_process";
import { ROOT, loadEnv, readJson, slugify, writeJson, ensureDir, WORK } from "./lib/util.ts";
import { loadConfig, loadFormat, openProject } from "./project.ts";
import { directStage, loadDirection } from "./pipeline/direction.ts";
import { addPresenter, beatsFor, cleanPresenter, listPresenters, presenterFor, presenterImage, presenterPreviewSvg, PRESENTER_ID, removePresenter } from "./pipeline/presenters.ts";
import { savePace, enginePace, PACE_LIMITS, paceOf, previewPace, SAMPLE_TEXT } from "./pipeline/pace.ts";
import { runDoctor } from "./lib/doctor.ts";
import { assetFile, assetMetaPath, assetSource, backtrace, plan, readScript } from "./engine/graph.ts";
import { commitScript, getRevision, listHistory, restoreRevision } from "./engine/history.ts";
import { reviseScript } from "./engine/revise.ts";
import { completeText, discoverProviderModels, listProviders } from "./providers/llm.ts";
import { PaidConfirmRequired, guardPaid, proposeFixes } from "./engine/stages.ts";
import { loadReview, fixPlan } from "./engine/review.ts";
import { applyVariant, listVariants } from "./engine/variants.ts";
import { estimate } from "./engine/estimate.ts";
import { referencePath } from "./engine/benchmark.ts";
import { factDebt, loadLedger } from "./engine/ledger.ts";
import { cleanNewVideo, createProject, setBriefDetails, setConversation, setNarrator, setDuration, setHarnessOptions, setMediaFolders, setRenderQuality, setStyles } from "./engine/brief.ts";
import { buildImagePromptBundle, importProjectAssets, loadVideoGuides, scanAssetsFolder } from "./engine/assets.ts";
import { bundledStylePreviewVideoPath, installedStylePreviews, listPiperVoices, resourcesView, runResource, stylePreviewPosterPath, stylePreviewVideoPath } from "./resources.ts";
import { STYLE_OPTIONS_META, cleanStyleOptions, listCategories, listCuratedArtStyles, listDramaStyles, loadArtStyle } from "./styles.ts";
import { FORMAT_IDS } from "./types.ts";
import type { FormatId } from "./types.ts";

loadEnv();
const PORT = Number(process.env.PORT ?? 8787);
// Set only by src/saas/call.ts: one request over a private socket, on behalf of the SaaS backend.
const SOCKET = process.env.STUDIO_SOCKET;
const LAN = process.argv.includes("--lan");
const TOKEN_FILE = join(WORK, ".server-token");
// Never an empty or short token: an empty one would let every request in.
const TOKEN = (() => {
  const env = process.env.STUDIO_TOKEN?.trim();
  if (env) { if (env.length < 16) throw new Error("STUDIO_TOKEN must be at least 16 characters."); return env; }
  const saved = existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, "utf8").trim() : "";
  if (saved.length >= 16) return saved;
  const t = randomBytes(18).toString("base64url");
  writeFileSync(TOKEN_FILE, t, { mode: 0o600 });
  return t;
})();
const WEB = existsSync(join(ROOT, "app", "build", "web")) ? join(ROOT, "app", "build", "web") : join(ROOT, "web");
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/, SCENE = /^[A-Za-z0-9_-]{1,32}$/;
const KEYS = ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL", "CLAUDE_CLI_MODEL", "SCRIPT_MODEL", "GEMINI_MODEL", "GEMINI_CLI_MODEL", "AGY_MODEL", "OPENCODE_MODEL", "GROK_MODEL", "CODEX_MODEL", "AIDER_MODEL", "ELEVENLABS_API_KEY", "LLM_COMMAND"];
const PLAIN_KEYS = new Set(["OPENAI_BASE_URL", "OPENAI_MODEL", "CLAUDE_CLI_MODEL", "SCRIPT_MODEL", "GEMINI_MODEL", "GEMINI_CLI_MODEL", "AGY_MODEL", "OPENCODE_MODEL", "GROK_MODEL", "CODEX_MODEL", "AIDER_MODEL", "LLM_COMMAND"]);

class HttpError extends Error { status: number; data?: unknown; constructor(status: number, msg: string, data?: unknown) { super(msg); this.status = status; this.data = data; } }
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".wav": "audio/wav", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".mov": "video/quicktime", ".webm": "video/webm", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".ico": "image/x-icon", ".otf": "font/otf", ".ttf": "font/ttf", ".srt": "application/x-subrip", ".md": "text/markdown; charset=utf-8" };

// ---------- jobs (one at a time: renders are heavy and stages share process state)
interface Job { id: string; slug: string; stage: string; state: "running" | "done" | "error"; log: string[]; error?: string; ok?: boolean; startedAt: string; endedAt?: string }
let job: Job | null = null;
let jobChild: ChildProcess | null = null;
process.on("exit", () => { try { jobChild?.kill(); } catch { /* already gone */ } });
const jobView = (slug?: string) => (job && (!slug || job.slug === slug) ? job : null);

function startJob(slug: string, stage: string, o: { force: boolean; confirm: boolean; n?: number; a?: number; b?: number; [k: string]: unknown }): Job {
  if (SOCKET) throw new HttpError(403, "Not available");   // SaaS jobs wait in the backend's queue
  if (job?.state === "running") throw new HttpError(409, `Busy: "${job.stage}" is running on ${job.slug}.`);
  const systemJob = stage === "setup-voice" || stage === "resource" || stage === "move-data-dir";   // not tied to a project
  const pr = systemJob ? null : openProject(slug);
  try { if (pr) guardPaid(pr, stage, o); } catch (e) { if (e instanceof PaidConfirmRequired) throw new HttpError(402, e.message, { estimate: e.estimate }); throw e; }
  const j: Job = { id: randomBytes(4).toString("hex"), slug, stage, state: "running", log: [], startedAt: new Date().toISOString() };
  job = j;
  // The job runs in its own process: render/voice/ffmpeg steps are synchronous and would freeze this API (and the phone app) for minutes.
  const payload = { slug, stage, force: o.force, n: o.n, a: o.a, b: o.b, quality: o.quality, small: !!o.small, action: o.action, id: o.id, params: o.params, to: o.to, move: !!o.move, preview: o.preview };
  const child = spawn(process.execPath, [join(ROOT, "src", "job.ts"), JSON.stringify(payload)], { cwd: ROOT, env: toolEnv(), stdio: ["ignore", "pipe", "pipe"] });
  jobChild = child;
  const feed = (buf: Buffer) => { for (const l of String(buf).split(/\r?\n/)) { const t = l.trim(); if (t) { j.log.push(t); if (j.log.length > 400) j.log.shift(); } } };
  child.stdout.on("data", feed); child.stderr.on("data", feed);
  child.on("error", e => { j.state = "error"; j.error = String(e.message); j.log.push(`✗ ${j.error}`); j.endedAt = new Date().toISOString(); });
  child.on("close", code => {
    if (j.state === "running") {
      if (code === 0 || code === 2) { j.ok = code === 0; j.state = "done"; }
      else { j.state = "error"; j.error = [...j.log].reverse().find(l => l.startsWith("✗"))?.replace(/^✗\s*/, "") ?? `the job stopped unexpectedly (exit ${code})`; if (!j.log.some(l => l.startsWith("✗"))) j.log.push(`✗ ${j.error}`); }
    }
    j.endedAt = new Date().toISOString();
    if (jobChild === child) jobChild = null;
  });
  return j;
}

// ---------- helpers
function send(res: ServerResponse, status: number, body: unknown) {
  const s = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(s) });
  res.end(s);
}
async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += (c as Buffer).length; if (n > limit) throw new HttpError(413, "Body too large"); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}
const readJsonBody = async (req: IncomingMessage) => { const b = await readBody(req, 2 << 20); return b.length ? JSON.parse(b.toString("utf8")) : {}; };

function sendFile(req: IncomingMessage, res: ServerResponse, file: string) {
  if (!existsSync(file) || !statSync(file).isFile()) throw new HttpError(404, "Not found");
  const size = statSync(file).size, type = MIME[extname(file).toLowerCase()] ?? "application/octet-stream";
  // The SaaS backend streams files itself (with seeking), so it only needs to know which one.
  if (SOCKET) { res.writeHead(200, { "content-type": type, "x-studio-file": encodeURIComponent(file) }); return res.end(); }
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": end - start + 1 });
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": "no-cache" });
  createReadStream(file).pipe(res);
}

const attachment = (name: string) => `attachment; filename="${name.replace(/[^\w.-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`;

const authed = (req: IncomingMessage, url: URL) => {
  if ((req.method === "GET" || req.method === "HEAD") && validSignature(TOKEN, url.pathname, url.searchParams.get("s"))) return true;
  const got = req.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(got), b = Buffer.from(TOKEN);
  return b.length >= 16 && a.length === b.length && timingSafeEqual(a, b);
};

function projectSummary(slug: string) {
  const dir = join(WORK, "projects", slug);
  const brief = readJson<{ format: string; topic: string; createdAt?: string }>(join(dir, "brief.json"));
  const pr = openProject(slug);
  const script = readScript(pr);
  const p = script ? plan(pr) : null;
  return {
    slug, topic: brief.topic, format: brief.format, createdAt: brief.createdAt, title: script?.title ?? null,
    style: pr.style?.id ?? null, dramaStyle: pr.dramaStyle?.id ?? null,
    hasScript: !!script, upToDate: p?.upToDate ?? false, staleCount: p?.stale.length ?? 0,
    hasVideo: existsSync(join(dir, "out", `${slug}.mp4`)),
    posted: existsSync(join(dir, "out", "posted.json")),
    thumb: script?.scenes.find(sc => previewPath(pr, sc.id))?.id ?? null,
    qaPassed: existsSync(join(dir, "qa.json")) ? !(readJson<{ checks: { level: string }[] }>(join(dir, "qa.json")).checks.some(c => c.level === "fail")) : null,
    qaWarnings: existsSync(join(dir, "qa.json")) ? readJson<{ checks: { level: string }[] }>(join(dir, "qa.json")).checks.filter(c => c.level === "warn").length : 0,
  };
}

function projectDetail(slug: string) {
  const pr = openProject(slug);
  const script = readScript(pr);
  const tj = pr.p("timing.json");
  const existingVideo = existsSync(pr.p("out", `${slug}.mp4`)) ? pr.p("out", `${slug}.mp4`) : null;
  const silent = existsSync(pr.p("out", `${slug}.silent.mp4`)) ? pr.p("out", `${slug}.silent.mp4`) : null;
  const audio = existsSync(pr.p("out", `${slug}.audio.m4a`)) ? pr.p("out", `${slug}.audio.m4a`) : null;
  const srtPath = existsSync(pr.p("out", `${slug}.srt`)) ? pr.p("out", `${slug}.srt`) : null;
  const qa = existsSync(pr.p("qa.json")) ? readJson<any>(pr.p("qa.json")) : null;
  const pub = existsSync(pr.p("out", "publish.json")) ? readJson<any>(pr.p("out", "publish.json")) : null;
  const checklistState = existsSync(pr.p("out", "publish-checklist.json")) ? readJson<any>(pr.p("out", "publish-checklist.json")) : null;
  const assets: Record<string, { source: string; ext: string } | null> = {};
  for (const sc of script?.scenes ?? []) {
    const f = assetFile(pr, sc.id);
    if (f) assets[sc.id] = { source: assetSource(pr, sc.id)!, ext: extname(f).slice(1) };
    else if (existsSync(graphicPath(pr, sc.id))) assets[sc.id] = { source: "graphic", ext: "json" };
    else assets[sc.id] = null;
  }
  const pl = script ? plan(pr) : null;
  return {
    ...projectSummary(slug), brief: readJson(pr.p("brief.json")), script, timing: existsSync(tj) ? readJson(tj) : null,
    qa, publish: pub, assets, videoGuides: loadVideoGuides(pr, script), imageGuides: buildImagePromptBundle(pr, script), plan: pl, history: listHistory(pr), job: jobView(slug),
    checklist: checklistFor(pr, jobView(slug)?.state === "running"),
    checklistState: checklistState,
    review: (() => { const r = loadReview(pr); return r ? { ...r, fix: fixPlan(r) } : null; })(),
    variants: listVariants(pr),
    benchmark: existsSync(pr.p("benchmark.json")) ? readJson(pr.p("benchmark.json")) : null,
    hasReference: existsSync(referencePath(pr)),
    polish: existsSync(pr.p("polish.json")) ? readJson(pr.p("polish.json")) : null,
    compare: existsSync(pr.p("compare.json")) ? readJson(pr.p("compare.json")) : null,
    facts: (() => { const s = readScript(pr); if (!s) return null; const d = factDebt(s, loadLedger(pr)); return { debt: d.total, false: d.false, unverified: d.unverified, unchecked: d.unchecked, items: d.items.map(i => ({ scene: i.scene, text: i.text, status: i.status, basis: i.basis, sources: loadLedger(pr)[i.key]?.sources ?? [] })) }; })(),
    frames: (script?.scenes ?? []).map(sc => sc.id).filter(id => previewPath(pr, id)),
    pictures: picturesView(pr, script),
    format: pr.format,
    artStyle: pr.style, styleOptions: pr.styleOptions, dramaStyleInfo: pr.dramaStyle,
    direction: loadDirection(pr),
    presenter: (() => { const p = presenterFor(pr); const s = readScript(pr); if (!p) return null; const b = s ? beatsFor(pr, s) : []; return { id: p.def.id, label: p.def.label, kind: p.def.kind, side: p.look.side, prop: p.look.prop, frequency: p.frequency, fromProject: (readJson<any>(pr.p("brief.json")).presenter ?? null) !== null, scenes: b.map((x, i) => ({ id: s!.scenes[i].id, ...x })).filter(x => x.pose !== "off") }; })(),
    presenterOff: readJson<any>(pr.p("brief.json")).presenter === "none",
    outputs: { video: existingVideo, silent, audio },
    srt: srtPath ? { path: srtPath, mime: "application/x-subrip" } : null,
  };
}

function publicArtStyles() {
  const publicText = (v: string) => v.replace(/hyperframes/gi, "SharkFrames");
  const publicSource = (src: any) => {
    if (!src || typeof src !== "object") return src;
    const origin = src.origin === "hyperframes" ? "sharkframes" : src.origin;
    const licence = typeof src.licence === "string" ? publicText(src.licence) : src.licence;
    const out: Record<string, unknown> = { origin, method: src.method, licence };
    const ref = typeof src.inspiredBy === "string" ? src.inspiredBy : "";
    if (ref && !/doorlessai|explainer-video|crazy mei/i.test(ref)) out.inspiredBy = ref;
    return out;
  };
  return listCuratedArtStyles().map(s => ({
    ...s,
    ...(s.catalog ? {
      catalog: {
        ...s.catalog,
        tags: Array.isArray(s.catalog.tags) ? s.catalog.tags.map(t => (t.toLowerCase() === "hyperframes" ? "sharkframes" : t)) : s.catalog.tags,
        source: publicSource(s.catalog.source),
      },
    } : {}),
  }));
}

function settingsView() {
  const cfg = loadConfig();
  const voices = piperVoiceDirs().flatMap(d => readdirSync(d).filter(f => f.endsWith(".onnx")).map(f => ({ name: f.replace(/\.onnx$/, ""), path: join(d, f) })));
  return {
    config: cfg, keys: Object.fromEntries(KEYS.map(k => [k, PLAIN_KEYS.has(k) ? (process.env[k] ?? "") : !!process.env[k]])),
    llmProviders: listProviders(cfg.providers.llm), piperVoices: voices, kokoro: { installed: !!kokoroFiles(), voices: allVoices() }, doctor: runDoctor(),
    formats: FORMAT_IDS.map(loadFormat),
    artStyles: publicArtStyles(), styleCategories: listCategories(), dramaStyles: listDramaStyles(),
    presenters: presentersView(cfg),
    pace: { current: paceOf(cfg), defaults: enginePace(cfg.providers.tts), engine: cfg.providers.tts, limits: PACE_LIMITS, sample: SAMPLE_TEXT },
  };
}

function presentersView(cfg = loadConfig()) {
  return { default: cleanPresenter(cfg.presenter), list: listPresenters().map(({ file: _f, ...p }) => ({ ...p, preview: `/presenters/${p.id}/preview` })) };
}

function saveSettings(b: any) {
  const p = join(WORK, "config", "studio.local.json");
  const cur = existsSync(p) ? readJson<any>(p) : {};
  for (const sec of ["channel", "providers", "voice", "audio", "video", "styleDefaults"]) if (b[sec] && typeof b[sec] === "object") cur[sec] = { ...cur[sec], ...b[sec] };
  // Voice roles are per-role maps: merge them so editing one role keeps the rest.
  if (b.voice && typeof b.voice === "object" && b.voice.roles && typeof b.voice.roles === "object") cur.voice = { ...cur.voice, roles: { ...(cur.voice?.roles ?? {}), ...b.voice.roles } };
  if (b.presenter && typeof b.presenter === "object") cur.presenter = cleanPresenter(b.presenter, cleanPresenter(cur.presenter));
  if (b.newVideo && typeof b.newVideo === "object") {
    try { cur.newVideo = cleanNewVideo(b.newVideo, cur.newVideo); } catch (e: any) { throw new HttpError(400, e.message); }
  }
  writeJson(p, cur);
  // Pace is validated and clamped; null = back to the measured defaults. Absent = left as it is.
  if (b.voice && "pace" in b.voice) savePace(b.voice.pace === null ? null : b.voice.pace, loadConfig().providers.tts);
}
function saveKeys(b: Record<string, string>) {
  const p = join(WORK, ".env");
  const lines = existsSync(p) ? readFileSync(p, "utf8").split("\n") : [];
  for (const [k, v] of Object.entries(b)) {
    if (!KEYS.includes(k) || typeof v !== "string" || /[\r\n]/.test(v)) continue;
    const i = lines.findIndex(l => l.startsWith(`${k}=`));
    if (!v) { if (i >= 0) lines.splice(i, 1); delete process.env[k]; continue; }
    if (i >= 0) lines[i] = `${k}=${v}`; else lines.push(`${k}=${v}`);
    process.env[k] = v;
  }
  writeFileSync(p, lines.filter((l, i, a) => l || i < a.length - 1).join("\n") + "\n", { mode: 0o600 });
}

// ---------- routing
async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const seg = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const m = req.method ?? "GET";
  const slugOf = (s?: string) => { if (!s || !SLUG.test(s)) throw new HttpError(400, "Bad project id"); return s; };
  const need = (slug: string) => { if (!existsSync(join(WORK, "projects", slug, "brief.json"))) throw new HttpError(404, "No such project"); return slug; };

  if (seg[0] === "health" && m === "GET") {
    const port = (server.address() as any)?.port ?? PORT;
    const ips = LAN ? Object.values(networkInterfaces()).flat().filter(i => i && i.family === "IPv4" && !i.internal).map(i => i!.address) : [];
    return send(res, 200, { ok: true, doctor: runDoctor(), job: jobView(), workspace: WORK, lan: LAN ? { port, urls: ips.map(ip => `http://${ip}:${port}`), web: existsSync(WEB) } : null });
  }
  if (seg[0] === "catalog" && m === "GET") {
    const styles = publicArtStyles().map(s => ({
      ...s,
      hasPoster: !!stylePreviewPosterPath(s.id) || existsSync(join(ROOT, "app", "assets", "styles", `${s.id}.webp`)),
      hasPreview: !!bundledStylePreviewVideoPath(s.id) || !!stylePreviewVideoPath(s.id),
    }));
    const previewCount = styles.filter(s => s.hasPreview).length;
    return send(res, 200, {
      formats: FORMAT_IDS.map(loadFormat),
      artStyles: styles,
      styleCategories: listCategories(),
      styleOptionsMeta: STYLE_OPTIONS_META,
      dramaStyles: listDramaStyles(),
      previews: { installed: previewCount > 0, bundled: true, count: previewCount },
    });
  }
  if (seg[0] === "styles" && seg[1] && m === "GET") {
    if (seg[2] === "poster") { const f = stylePreviewPosterPath(seg[1]); if (!f) throw new HttpError(404, "No poster"); return sendFile(req, res, f); }
    if (seg[2] === "preview") {
      const f = stylePreviewVideoPath(seg[1]) ?? bundledStylePreviewVideoPath(seg[1]);
      if (!f) throw new HttpError(404, "No preview downloaded");
      return sendFile(req, res, f);
    }
    throw new HttpError(404, "Unknown route");
  }
  if (seg[0] === "settings" && !seg[1]) {
    if (m === "PUT") { saveSettings(await readJsonBody(req)); }
    return send(res, 200, settingsView());
  }
  // Hear a pace before saving it: synthesise a sample sentence, return its measured rate and a URL to the audio.
  if (seg[0] === "cli") {
    // Changing a PATH is only for the person at this computer: never for a phone or a remote client of a shared server.
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");
    if (!local) return send(res, 200, { available: false, reason: "Open the app on the computer that runs the engine to add the command to its PATH.", command: CLI_NAME, installed: false, ready: false, bySystem: false, detail: "" });
    try {
      if (m === "POST") return send(res, 200, cliInstall());
      if (m === "DELETE") return send(res, 200, cliRemove());
      return send(res, 200, cliStatus());
    } catch (e: any) { throw new HttpError(400, String(e.message ?? e)); }
  }
  if (seg[0] === "settings" && seg[1] === "install-voice") {
    if (m === "POST") { const b = await readJsonBody(req); return send(res, 202, startJob("_setup", "setup-voice", { force: false, confirm: true, small: !!b?.small } as any)); }
    return send(res, 200, { job: jobView("_setup"), installed: !!kokoroFiles() });
  }
  if (seg[0] === "settings" && seg[1] === "test-llm" && m === "POST") {
    const b = await readJsonBody(req);
    const cfg = loadConfig();
    const setting = typeof b?.provider === "string" && b.provider.trim() ? b.provider.trim() : cfg.providers.llm;
    const savedEnv: Record<string, string | undefined> = {};
    if (b?.overrides && typeof b.overrides === "object") {
      for (const [key, val] of Object.entries(b.overrides as Record<string, unknown>)) {
        if (!KEYS.includes(key) || typeof val !== "string" || /[\r\n]/.test(val)) continue;
        const trimmed = val.trim();
        if (!trimmed && !PLAIN_KEYS.has(key)) continue;
        savedEnv[key] = process.env[key];
        if (!trimmed) delete process.env[key];
        else process.env[key] = trimmed;
      }
    }
    const t0 = Date.now();
    try {
      const r = await completeText(setting, {
        system: "Reply with exactly one word: OK",
        user: "Ping",
      });
      return send(res, 200, { ok: true, provider: r.provider, reply: r.text.trim().slice(0, 80), latencyMs: Date.now() - t0 });
    } catch (e: any) {
      return send(res, 200, { ok: false, provider: setting, error: String(e?.message ?? e).slice(0, 300), latencyMs: Date.now() - t0 });
    } finally {
      for (const [key, prev] of Object.entries(savedEnv)) {
        if (prev === undefined) delete process.env[key];
        else process.env[key] = prev;
      }
    }
  }
  if (seg[0] === "settings" && seg[1] === "models" && m === "GET") {
    const cfg = loadConfig();
    return send(res, 200, await discoverProviderModels(cfg.providers.llm, {
      provider: url.searchParams.get("provider") ?? undefined,
      baseUrl: url.searchParams.get("baseUrl") ?? undefined,
    }));
  }
  if (seg[0] === "settings" && seg[1] === "pace-preview" && m === "POST") {
    const b = await readJsonBody(req);
    const cfg = loadConfig();
    if (typeof b?.engine === "string" && ["silent", "kokoro", "piper", "elevenlabs", "espeak"].includes(b.engine)) {
      cfg.providers.tts = b.engine as typeof cfg.providers.tts;
    }
    let r;
    try { r = await previewPace(cfg, b?.pace ?? {}, typeof b?.text === "string" ? b.text : undefined, typeof b?.voice === "string" && /^[\w:.,\/\\ -]{1,300}$/.test(b.voice) ? b.voice : undefined); }
    catch (e: any) { throw new HttpError(400, `Could not voice the sample: ${String(e.message).slice(0, 300)}`); }
    const { file: _f, ...out } = r;
    return send(res, 200, { ...out, audio: `/settings/pace-preview.${r.file.split(".").pop()}` });
  }
  if (seg[0] === "settings" && /^pace-preview\.(wav|mp3)$/.test(seg[1] ?? "") && m === "GET") return sendFile(req, res, join(WORK, ".cache", seg[1]));
  if (seg[0] === "settings" && seg[1] === "keys" && m === "PUT") { saveKeys(await readJsonBody(req)); return send(res, 200, settingsView()); }

  if (seg[0] === "resources") {
    if (!seg[1] && m === "GET") return send(res, 200, { ...resourcesView(), job: jobView("_resources") });
    if (seg[1] === "piper-voices" && m === "GET") {
      try { return send(res, 200, { voices: await listPiperVoices({ family: url.searchParams.get("family") ?? undefined, q: url.searchParams.get("q") ?? undefined }) }); }
      catch (e: any) { throw new HttpError(502, e.message); }
    }
    if (seg[1] === "install" && m === "POST") {
      const b = await readJsonBody(req);
      return send(res, 202, startJob("_resources", "resource", { force: false, confirm: true, action: "install", id: String(b?.id ?? ""), params: b ?? {} }));
    }
    if (seg[1] === "remove" && m === "POST") {
      const b = await readJsonBody(req);
      try { await runResource("remove", String(b?.id ?? ""), b ?? {}); return send(res, 200, { ...resourcesView(), job: jobView("_resources") }); }
      catch (e: any) { throw new HttpError(400, e.message); }
    }
    if (seg[1] === "data-dir" && m === "POST") {
      const b = await readJsonBody(req);
      return send(res, 202, startJob("_resources", "move-data-dir", { force: false, confirm: true, to: String(b?.to ?? ""), move: !!b?.move }));
    }
    throw new HttpError(404, "Unknown route");
  }

  if (seg[0] === "presenters") {
    if (!seg[1] && m === "GET") return send(res, 200, presentersView());
    const id = seg[1] ?? "";
    if (!PRESENTER_ID.test(id)) throw new HttpError(400, "Bad presenter name");
    if (seg[2] === "preview" && m === "GET") {
      const svg = presenterPreviewSvg(id, url.searchParams.get("seed") ?? "preview");
      if (svg) { res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "no-cache" }); return res.end(svg); }
      const f = presenterImage(id);
      if (!f) throw new HttpError(404, "No such presenter");
      return sendFile(req, res, f);
    }
    if (!seg[2] && m === "PUT") {
      const type = String(req.headers["content-type"] ?? "").split(";")[0];
      const ext = ({ "image/png": ".png", "image/webp": ".webp", "image/jpeg": ".jpg" } as Record<string, string>)[type];
      if (!ext) throw new HttpError(415, "Upload a PNG, WebP or JPG image.");
      try { addPresenter(id, await readBody(req, 9 << 20), ext); } catch (e: any) { throw new HttpError(400, e.message); }
      return send(res, 200, presentersView());
    }
    if (!seg[2] && m === "DELETE") { try { removePresenter(id); } catch (e: any) { throw new HttpError(400, e.message); } return send(res, 200, presentersView()); }
    throw new HttpError(404, "Unknown route");
  }
  if (seg[0] !== "projects") throw new HttpError(404, "Unknown route");
  if (!seg[1]) {
    if (m === "GET") {
      const base = join(WORK, "projects");
      // The hosted service keeps its own queue, so it says which videos are waiting or being made.
      const making = new Set((url.searchParams.get("making") ?? "").split(","));
      const list = (existsSync(base) ? readdirSync(base).filter(n => existsSync(join(base, n, "brief.json"))) : []).map(n => {
        const v = projectSummary(n);
        return { ...v, state: videoState(v, making.has(n) || jobView(n)?.state === "running") };
      }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      // Apps from before pages existed ask without one and get everything.
      return send(res, 200, url.searchParams.has("page") ? pageOf(list, url.searchParams) : list);
    }
    if (m === "POST") {
      const b = await readJsonBody(req);
      let final: string;
      try { final = createProject({ format: b.format, topic: b.topic, notes: b.notes, style: b.style, styleOptions: b.styleOptions, dramaStyle: b.dramaStyle, durationSeconds: b.durationSeconds != null ? Number(b.durationSeconds) : undefined, narrativeMode: b.narrativeMode, visualEngine: b.visualEngine, skipAutoReview: !!b.skipAutoReview, assetsDir: b.assetsDir, docsDir: b.docsDir, conversation: b.conversation }); }
      catch (e: any) { throw new HttpError(400, e.message); }
      return send(res, 201, projectSummary(final));
    }
  }
  const slug = need(slugOf(seg[1]));
  const sub = seg[2];
  if (!sub) {
    if (m === "GET") return send(res, 200, projectDetail(slug));
    if (m === "DELETE") { if (job?.state === "running" && job.slug === slug) throw new HttpError(409, "A job is running on this project."); rmSync(join(WORK, "projects", slug), { recursive: true, force: true }); return send(res, 200, { ok: true }); }
  }
  const pr = openProject(slug);
  switch (sub) {
    case "script": {
      if (m === "PUT") {
        const b = await readJsonBody(req);
        try { const r = commitScript(pr, b.script, String(b.reason ?? "edited in app").slice(0, 120)); return send(res, 200, { changes: r.changes, rev: r.rev, plan: plan(pr) }); }
        catch (e: any) { throw new HttpError(422, e.message); }
      }
      break;
    }
    case "revise": {
      if (m !== "POST") break;
      const b = await readJsonBody(req);
      const cur = readScript(pr); if (!cur) throw new HttpError(409, "No script yet.");
      if (!String(b.instruction ?? "").trim()) throw new HttpError(400, "Say what to change.");
      try { return send(res, 200, await reviseScript(pr, cur, { instruction: String(b.instruction).slice(0, 1000), scenes: Array.isArray(b.scenes) ? b.scenes.filter((x: unknown) => typeof x === "string" && SCENE.test(x)) : [], allowGlobal: !!b.allowGlobal })); }
      catch (e: any) { throw new HttpError(502, e.message); }
    }
    case "preview": {
      // POST: start (or return the cached) preview. GET /preview/<key>?kind=look|draft: the picture or clip itself.
      if (m === "POST") {
        const b = await readJsonBody(req);
        const kind = b?.kind === "draft" ? "draft" : b?.kind === "look" ? "look" : null;
        if (!kind) throw new HttpError(400, "Say what to preview: look or draft.");
        if (b.style !== undefined && !/^[a-z0-9-]{1,60}$/.test(String(b.style))) throw new HttpError(400, "Unknown look.");
        const reqd = {
          kind,
          ...(b.style ? { style: String(b.style) } : {}),
          ...(b.styleOptions && typeof b.styleOptions === "object" ? { styleOptions: cleanStyleOptions(b.styleOptions) } : {}),
          ...(b.scenes ? { scenes: Math.max(1, Math.min(6, Number(b.scenes) || 1)) } : {}),
        } as const;
        try {
          const hit = cachedPreview(slug, reqd);
          if (hit) return send(res, 200, { state: "done", cached: true, key: hit.key, type: hit.type, kind });
          if (b.peek) return send(res, 200, { state: "none", kind });   // just checking: nothing is started
          if (b.style) loadArtStyle(String(b.style));
          return send(res, 202, startJob(slug, "preview", { force: false, confirm: true, preview: reqd }));
        } catch (e: any) { if (e instanceof HttpError) throw e; throw new HttpError(400, String(e.message ?? e)); }
      }
      const key = seg[3] ?? "";
      const kind = url.searchParams.get("kind") === "draft" ? "draft" : "look";
      if (!/^[a-f0-9]{16}$/.test(key)) throw new HttpError(404, "Not found");
      return sendFile(req, res, previewFile(slug, key, kind));
    }
    case "downloads": {
      if (m !== "GET") break;
      return send(res, 200, { files: listDownloads(pr).map(d => ({ key: d.key, label: d.label, group: d.group, name: d.name, size: downloadSize(d) })), bundle: bundleName(pr) });
    }
    case "download": {
      if (m !== "GET") break;
      if (seg[3] === "all") {
        const entries = bundleEntries(pr);
        if (!entries.length) throw new HttpError(404, "Nothing to download yet");
        res.writeHead(200, { "content-type": "application/zip", "content-disposition": attachment(bundleName(pr)) });
        writeZip(entries, c => res.write(c));
        return res.end();
      }
      const d = listDownloads(pr).find(x => x.key === seg[3]);
      if (!d) throw new HttpError(404, "Not made yet");
      res.setHeader("content-disposition", attachment(d.name));
      if (d.path) return sendFile(req, res, d.path);
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "content-length": d.data!.length });
      return res.end(d.data);
    }
    case "checklist": return send(res, 200, checklistFor(pr, job?.state === "running" && job.slug === slug));
    case "outputs": {
      const pr = openProject(slug);
      const existing = existsSync(pr.p("out", `${slug}.mp4`)) ? pr.p("out", `${slug}.mp4`) : null;
      const silent = existsSync(pr.p("out", `${slug}.silent.mp4`)) ? pr.p("out", `${slug}.silent.mp4`) : null;
      const audio = existsSync(pr.p("out", `${slug}.audio.m4a`)) ? pr.p("out", `${slug}.audio.m4a`) : null;
      return send(res, 200, { video: existing, silent, audio });
    }
    case "srt": {
      const pr = openProject(slug);
      const srtPath = pr.p("out", `${slug}.srt`);
      if (existsSync(srtPath)) return sendFile(req, res, srtPath);
      return send(res, 200, { path: srtPath, mime: "application/x-subrip", exists: false });
    }
    case "posted": {
      if (m !== "PUT") break;
      const path = pr.p("out", "posted.json");
      if ((await readJsonBody(req)).posted) { ensureDir(pr.p("out")); writeJson(path, { at: new Date().toISOString() }); } else rmSync(path, { force: true });
      return send(res, 200, { ok: true });
    }
    case "publish": {
      if (seg[3] === "checklist" && m === "PUT") {
        const b = await readJsonBody(req);
        const pr = openProject(slug);
        const path = pr.p("out", "publish-checklist.json");
        writeJson(path, { title: b.title, completed: Array.isArray(b.completed) ? b.completed : [] });
        return send(res, 200, { ok: true });
      }
      break;
    }
    case "plan": return send(res, 200, { plan: plan(pr), trace: seg[3] ? backtrace(plan(pr), decodeURIComponent(seg[3])) : null });
    case "history": {
      if (m === "GET" && !seg[3]) return send(res, 200, listHistory(pr));
      if (m === "GET") return send(res, 200, getRevision(pr, Number(seg[3])));
      if (m === "POST" && seg[4] === "restore") { try { const r = restoreRevision(pr, Number(seg[3])); return send(res, 200, { changes: r.changes, rev: r.rev, plan: plan(pr) }); } catch (e: any) { throw new HttpError(404, e.message); } }
      break;
    }
    case "run": {
      if (m !== "POST") break;
      const b = await readJsonBody(req);
      const quality = b.quality === "draft" || b.quality === "looks" || b.quality === "delivery" ? b.quality : undefined;
      if (quality && (String(b.stage ?? "build") === "build" || String(b.stage ?? "") === "render")) {
        setRenderQuality(slug, quality);
      }
      return send(res, 202, startJob(slug, String(b.stage ?? "build"), { force: !!b.force, confirm: !!b.confirm, n: Number(b.n) || undefined, a: Number(b.a) || undefined, b: Number(b.b) || undefined, quality }));
    }
    case "job": {
      if (m === "DELETE") {
        if (job && job.slug === slug && job.state === "running") {
          job.state = "error";
          job.error = "Cancelled by user";
          job.log.push("✗ Cancelled by user");
          job.endedAt = new Date().toISOString();
          try { jobChild?.kill("SIGTERM"); } catch { /* already exited */ }
          jobChild = null;
        }
        return send(res, 200, jobView(slug));
      }
      return send(res, 200, jobView(slug));
    }
    case "brief": {
      if (m !== "PUT") break;
      const b = await readJsonBody(req);
      try {
        if ("topic" in b || "notes" in b || "format" in b) {
          setBriefDetails(slug, {
            topic: "topic" in b ? String(b.topic ?? "") : undefined,
            notes: "notes" in b ? (b.notes == null ? null : String(b.notes)) : undefined,
            format: "format" in b ? String(b.format ?? "") : undefined,
            style: b.style, dramaStyle: b.dramaStyle,
          });
        }
        if (b.style !== undefined || b.dramaStyle !== undefined || "styleOptions" in b) {
          setStyles(slug, { style: b.style, dramaStyle: b.dramaStyle, styleOptions: b.styleOptions });
        }
        if ("assetsDir" in b || "docsDir" in b) setMediaFolders(slug, { assetsDir: b.assetsDir, docsDir: b.docsDir });
        if ("durationSeconds" in b) setDuration(slug, b.durationSeconds == null ? null : Number(b.durationSeconds));
        if ("renderQuality" in b) {
          const rq = b.renderQuality === "draft" || b.renderQuality === "looks" || b.renderQuality === "delivery" ? b.renderQuality : null;
          setRenderQuality(slug, rq);
        }
        if ("narrativeMode" in b || "visualEngine" in b || "skipAutoReview" in b) {
          setHarnessOptions(slug, {
            narrativeMode: "narrativeMode" in b ? (b.narrativeMode ?? null) : undefined,
            visualEngine: "visualEngine" in b ? (b.visualEngine ?? null) : undefined,
            skipAutoReview: "skipAutoReview" in b ? (b.skipAutoReview ?? null) : undefined,
          });
        }
        if ("conversation" in b) setConversation(slug, b.conversation);
        if ("kokoroVoice" in b) setNarrator(slug, b.kokoroVoice ? String(b.kokoroVoice) : null, "voiceSpeed" in b ? b.voiceSpeed : undefined);
      } catch (e: any) { throw new HttpError(400, e.message); }
      return send(res, 200, { brief: readJson(join(WORK, "projects", slug, "brief.json")), plan: plan(openProject(slug)) });
    }
    case "assets-folder": {
      const brief = readJson<any>(pr.p("brief.json"));
      if (m === "PUT") {
        const b = await readJsonBody(req);
        try { setMediaFolders(slug, { assetsDir: b.assetsDir, docsDir: b.docsDir }); } catch (e: any) { throw new HttpError(400, e.message); }
      }
      const cur = readJson<any>(pr.p("brief.json"));
      const dir = url.searchParams.get("dir") ?? cur.assetsDir;
      const docs = url.searchParams.get("docsDir") ?? cur.docsDir;
      if (!dir) return send(res, 200, { assetsDir: null, docsDir: cur.docsDir ?? null, files: [], guides: [], matches: [] });
      try {
        const scan = scanAssetsFolder(dir, docs ?? undefined, readScript(pr));
        return send(res, 200, { assetsDir: dir, docsDir: cur.docsDir ?? null, ...scan });
      } catch (e: any) { throw new HttpError(400, e.message); }
    }
    case "presenter": {
      // body: {presenter: "none" | "default" | {id, side?, frequency?, prop?}}
      if (m !== "PUT") break;
      const b = await readJsonBody(req);
      const brief = readJson<any>(pr.p("brief.json"));
      if (b.presenter === "default") delete brief.presenter;
      else if (b.presenter === "none") brief.presenter = "none";
      else if (b.presenter && typeof b.presenter === "object") {
        if (!listPresenters().some(x => x.id === b.presenter.id)) throw new HttpError(400, "No such presenter");
        brief.presenter = cleanPresenter(b.presenter, cleanPresenter(pr.config.presenter));
      } else throw new HttpError(400, "presenter must be \"none\", \"default\" or {id,…}");
      writeJson(pr.p("brief.json"), brief);
      return send(res, 200, projectDetail(slug));
    }
    case "direct": {
      // Re-pick the art direction from the script (an AI call, ~30 s). body: {mode?: "light"|"dark"}
      if (m !== "POST") break;
      const b = await readJsonBody(req);
      try { await directStage(pr, { force: true, mode: b.mode === "light" || b.mode === "dark" ? b.mode : undefined }); } catch (e: any) { throw new HttpError(502, e.message); }
      return send(res, 200, projectDetail(slug));
    }
    case "estimate": return send(res, 200, estimate(pr, url.searchParams.get("stage") ?? "build", url.searchParams.get("force") === "1"));
    case "variants": {
      if (m === "POST" && seg[4] === "apply") {
        try { const r = applyVariant(pr, seg[3]); return send(res, 200, { changes: r.changes, rev: r.rev, plan: plan(pr) }); } catch (e: any) { throw new HttpError(404, e.message); }
      }
      if (m === "GET") return send(res, 200, listVariants(pr));
      break;
    }
    case "fixes": {
      if (m !== "POST") break;
      const b = await readJsonBody(req);
      try { return send(res, 200, (await proposeFixes(pr, b.severity === "minor" ? "minor" : "major")) ?? { changes: [], proposal: null }); }
      catch (e: any) { throw new HttpError(502, e.message); }
    }
    case "reference": {
      if (m === "DELETE") { rmSync(referencePath(pr), { force: true }); rmSync(pr.p("benchmark.json"), { force: true }); return send(res, 200, { ok: true }); }
      if (m !== "PUT") break;
      const type = String(req.headers["content-type"] ?? "").split(";")[0];
      if (!/^video\//.test(type)) throw new HttpError(415, "Upload a video file (MP4, MOV or WebM).");
      const body = await readBody(req, 300 << 20);
      mkdirSync(pr.p("reference"), { recursive: true });
      writeFileSync(referencePath(pr), body);
      return send(res, 200, { ok: true });
    }
    case "cast": {
      if (seg[3] === "preview" && m === "POST") {
        const b = await readJsonBody(req);
        const s = readScript(pr);
        const cfg = pr.config;
        const member = s?.cast?.find((c: any) => c.id === b?.speakerId);
        const voice = typeof b?.voice === "string" && b.voice.trim()
          ? b.voice.trim()
          : (cfg.providers.tts === "piper" ? (member?.piperModel ?? cfg.voice.piperModel) : (member?.kokoroVoice ?? cfg.voice.roles?.[member?.voice ?? "narrator"]?.kokoroVoice ?? cfg.voice.kokoroVoice ?? "af_heart"));
        const sample = typeof b?.text === "string" && b.text.trim()
          ? b.text.trim()
          : (s?.scenes.flatMap((sc: any) => sc.lines ?? []).find((l: any) => l.speaker === b?.speakerId)?.text ?? `Hello, I am ${member?.name ?? b?.speakerId ?? "speaker"}.`);
        let r;
        try { r = await previewPace(cfg, b?.speed ? { lengthScale: paceOf(cfg).lengthScale * Number(b.speed) } : {}, sample, voice); }
        catch (e: any) { throw new HttpError(400, `Could not voice character sample: ${String(e.message).slice(0, 300)}`); }
        const { file: _f, ...out } = r;
        return send(res, 200, { ...out, audio: `/settings/pace-preview.${r.file.split(".").pop()}` });
      }
      break;
    }
    case "assets": {
      const sid = seg[3];
      if (sid === "import" && m === "POST") {
        const b = await readJsonBody(req);
        const cur = readJson<any>(pr.p("brief.json"));
        const dir = typeof b.assetsDir === "string" ? b.assetsDir : cur.assetsDir;
        const docs = typeof b.docsDir === "string" ? b.docsDir : cur.docsDir;
        try {
          if (typeof b.assetsDir === "string" || typeof b.docsDir === "string") setMediaFolders(slug, { assetsDir: b.assetsDir, docsDir: b.docsDir });
          const assigns = Array.isArray(b.assignments)
            ? b.assignments
            : dir ? scanAssetsFolder(dir, docs ?? undefined, readScript(pr)).matches.map(x => ({ sceneId: x.sceneId, file: x.file })) : [];
          const imported = importProjectAssets(pr, assigns);
          return send(res, 200, { imported, project: projectDetail(slug) });
        } catch (e: any) { throw new HttpError(400, e.message); }
      }
      if (!sid || !SCENE.test(sid) || !readScript(pr)?.scenes.some(s => s.id === sid)) throw new HttpError(404, "No such scene");
      if (m === "GET") { const f = assetFile(pr, sid); if (!f) throw new HttpError(404, "No asset"); return sendFile(req, res, f); }
      if (m === "DELETE") {
        keepPrevious(pr, sid);
        const f = assetFile(pr, sid); if (f) rmSync(f); rmSync(assetMetaPath(pr, sid), { force: true }); rmSync(stillPath(pr, sid), { force: true });
        return send(res, 200, { plan: plan(pr) });
      }
      if (m === "PUT") {
        const type = String(req.headers["content-type"] ?? "").split(";")[0];
        const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as Record<string, string>)[type];
        if (!ext) throw new HttpError(415, "Use PNG, JPG, WebP, GIF, MP4, WebM or MOV.");
        const body = await readBody(req, 300 << 20);
        keepPrevious(pr, sid);
        const old = assetFile(pr, sid); if (old) rmSync(old);
        rmSync(stillPath(pr, sid), { force: true });
        mkdirSync(pr.p("assets"), { recursive: true });
        writeFileSync(pr.p("assets", `${sid}.${ext}`), body);
        writeFileSync(assetMetaPath(pr, sid), JSON.stringify({ source: "upload" }));
        return send(res, 200, { plan: plan(pr) });
      }
      break;
    }
    case "publish-kit": {
      if (m !== "PUT") break;
      try { editPublishKit(pr, await readJsonBody(req)); } catch (e: any) { throw new HttpError(400, e.message); }
      return send(res, 200, { ok: true });
    }
    case "voice-clip": {
      if (seg[3] === "all") return sendFile(req, res, pr.p("audio", "mix.m4a"));
      if (!SCENE.test(seg[3] ?? "")) throw new HttpError(400, "Bad scene");
      return sendFile(req, res, pr.p("audio", `${seg[3]}.wav`));
    }
    case "pictures": {
      const sid = seg[3] ?? "", what = seg[4];
      if (!SCENE.test(sid) || !readScript(pr)?.scenes.some(s => s.id === sid)) throw new HttpError(404, "No such scene");
      try {
        if (what === "prompt" && m === "GET") return send(res, 200, picturePrompts(pr, sid));
        if (what === "notes") {
          if (m === "POST" && !seg[5]) return send(res, 200, addNote(pr, sid, String((await readJsonBody(req)).text ?? "")));
          if (m === "PUT" && seg[5]) { setNoteDone(pr, sid, seg[5], !!(await readJsonBody(req)).done); return send(res, 200, { ok: true }); }
          if (m === "DELETE" && seg[5]) { deleteNote(pr, sid, seg[5]); return send(res, 200, { ok: true }); }
        }
        if (what === "redraw" && m === "POST") {
          const b = await readJsonBody(req);
          return send(res, 202, startJob(slug, "redraw", { force: false, confirm: !!b.confirm, id: sid, params: { instruction: String(b.instruction ?? "").slice(0, 600), fresh: !!b.fresh } }));
        }
        if (what === "undo" && m === "POST") {
          if (job?.state === "running" && job.slug === slug) throw new HttpError(409, "Wait for the current job to finish.");
          undoPicture(pr, sid);
          return send(res, 200, { plan: plan(pr) });
        }
      } catch (e: any) { throw e instanceof HttpError ? e : new HttpError(400, e.message); }
      break;
    }
    case "frame": { if (!SCENE.test(seg[3] ?? "")) throw new HttpError(400, "Bad scene"); return sendFile(req, res, previewPath(pr, seg[3]) ?? pr.p("out", "frames", `${seg[3]}.jpg`)); }
    case "video": return sendFile(req, res, pr.p("out", `${slug}.mp4`));
    case "silent": return sendFile(req, res, pr.p("out", `${slug}.silent.mp4`));
    case "audio": return sendFile(req, res, pr.p("out", `${slug}.audio.m4a`));
  }
  throw new HttpError(404, "Unknown route");
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "authorization, content-type");
  res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  try {
    if (url.pathname.startsWith("/api")) {
      if (!authed(req, url)) throw new HttpError(401, "Missing or wrong token");
      return await api(req, res, url);
    }
    if (!existsSync(WEB)) { res.writeHead(200, { "content-type": "text/plain" }); return res.end("shark-shorts-studio API is running. Build the app: cd app && flutter build web\n"); }
    let p = normalize(join(WEB, decodeURIComponent(url.pathname)));
    if (!p.startsWith(WEB)) throw new HttpError(403, "Forbidden");
    if (!existsSync(p) || statSync(p).isDirectory()) {
      // Return 404 for missing static assets instead of SPA index.html so Flutter's errorBuilder triggers cleanly.
      if (url.pathname.startsWith("/assets/") || /\.(webp|png|jpe?g|gif|mp4|webm|mov|m4a|mp3|wav|wasm|js|mjs|css|json|otf|ttf|svg|ico)$/i.test(url.pathname)) {
        throw new HttpError(404, "Not found");
      }
      p = join(WEB, "index.html");
    }
    sendFile(req, res, p);
  } catch (e: any) {
    if (res.headersSent) return res.end();
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.data as object ?? {}) });
    if (e instanceof SyntaxError) return send(res, 400, { error: "Invalid JSON" });
    console.error(e); send(res, 500, { error: String(e.message ?? e) });
  }
});
server.requestTimeout = 0;
if (SOCKET) server.listen(SOCKET);
else server.listen(PORT, LAN ? "0.0.0.0" : "127.0.0.1", () => {
  const lan = Object.values(networkInterfaces()).flat().find(i => i && i.family === "IPv4" && !i.internal)?.address;
  console.log(`\nshark-shorts-studio server\n  token: ${TOKEN}\n  open:  http://127.0.0.1:${PORT}/?token=${TOKEN}`);
  if (LAN && lan) console.log(`  phone: http://${lan}:${PORT}/?token=${TOKEN}   (same Wi-Fi; anyone with this link can use the server)`);
  console.log(existsSync(WEB) ? "  web app: served at /" : "  web app: not built yet (cd app && flutter build web)");
});
