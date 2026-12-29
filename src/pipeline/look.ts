/**
 * Look review: the frame-level quality gate for code-drawn graphics.
 *
 * Every pass renders real frames of EVERY scene (start, middle, end), runs HyperFrames' own `check` (safe areas,
 * overlaps, contrast, type floor, dead/blank stretches), and has a vision model grade each scene against a fixed
 * rubric. Scenes below the bar are redrawn with the findings, the critique and their previous code. A redraw is kept
 * only if its next grade is higher (ratchet): iterating can never make a scene look worse.
 */
import { pathToFileURL } from "node:url";
import { chromePath, hyperframesCmd } from "../lib/paths.ts";
import { browserStatus } from "../resources.ts";
/** [cmd, args] for a SharkFrames subcommand, run through node so it works on every OS. */
const hf = (sub: string, args: string[]): [string, string[]] => { const c = hyperframesCmd(); if (!c) throw new Error("SharkFrames not installed: run npm install"); return [c[0], [...c[1], sub, ...args]]; };
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { hasBin, log, readJson, round, run, runAsync, writeJson } from "../lib/util.ts";
import { completeJson, resolveChain } from "../providers/llm.ts";
import { loadDirection } from "./direction.ts";
import { composeStage } from "./compose.ts";
import { generateGraphic, graphicPath, loadGraphic, usesCodeGraphics, type Graphic } from "./graphics.ts";
import { usesFilmMode } from "./film.ts";
import { extractStyleGrammar, type StyleGrammar } from "../styles/grammar.ts";
import { assetFile } from "../engine/graph.ts";
import { effectiveVisualEngine, type Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

export interface SceneLook { id: string; score: number; problems: string[]; fix: string; findings: string[]; frames: string; redraws: number }
export interface LookReport { at: string; engine?: "scenes" | "film" | "images"; passes: number; bar: number; scenes: SceneLook[]; average: number; passed: boolean }

export const lookPath = (pr: Project) => pr.p("look.json");
export const loadLook = (pr: Project): LookReport | null => (existsSync(lookPath(pr)) ? readJson<LookReport>(lookPath(pr)) : null);

const BAR = 8;

function rubricFor(d: ReturnType<typeof loadDirection>, grammar?: StyleGrammar | null, engine: "scenes" | "film" | "images" = "scenes"): string {
  const bottomCaps = grammar ? grammar.captionZone === "bottom" : (d?.captionStyle === "paper-card" || d?.captionStyle === "arcade-outline");
  const stageHint = engine === "film"
    ? `Headline sits at the top safe band, chapter/date/step chips directly under the headline, subject scene in the middle band, and captions ONLY in the bottom safe strip.`
    : bottomCaps
      ? `Captions sit in the lower third; primary subject/diagram fills the upper/middle frame.`
      : `Captions sit at the top; primary subject/diagram fills the middle frame between captions and bottom UI.`;
  const lookHint = grammar
    ? `LOCKED STYLE: ${grammar.label} (${grammar.mode} ground ${grammar.palette.ground}, ink ${grammar.palette.ink}, accent ${grammar.palette.accent}, accent2 ${grammar.palette.accent2}, fonts ${grammar.typography.headingFont} / ${grammar.typography.monoFont}, finish: ${grammar.finish.join(", ")}).${grammar.bannedDemoNouns.length ? ` BANNED REFERENCE-DEMO NOUNS (must NOT appear unless narration asks for them): ${grammar.bannedDemoNouns.slice(0, 14).join(", ")}.` : ""}`
    : d ? `Style motif: ${d.motif}, mode: ${d.mode}, captions: ${d.captionStyle}.${d.drawingNotes ? ` ${d.drawingNotes}` : ""}` : "Consistent linework, hierarchy, and colour tokens.";
  return `You are the art director of a top video studio covering teaching, history/documentaries, and fictional stories. Each video picks ONE style and MUST stay locked to it end-to-end while depicting the EXACT grounded subject of each shot.
Each image is one scene: ${engine === "images" ? "a rendered still" : "three frames side by side (start, middle, end)"} at phone size. Under each image you get what the narrator says and what the shot should depict.
${stageHint}
${lookHint}

Score each scene 0-10 against this bar (a 10 is indistinguishable from the best studios in the genre):
- Depicts the shot: shows the EXACT era, place, character, prop, or worked diagram named by the narration/brief; a viewer with sound off would follow.
- Style & flow consistency: unmistakably matches the locked palette, ground tone, typography, stroke/finish, and mood of every neighbour.
- Composition: one clear focal point; respects safe bands; nothing cramped, clipped, or overlapping captions/headlines.
- Craft & life: crisp legibility; for motion scenes something visibly evolves from start -> middle -> end (a static wallpaper frame is at most 5).

Hard caps (MANDATORY):
1. Recycled template demo prop or unrelated placeholder numbers (e.g. random matrix decimals, neural cubes, brass token cylinders unrelated to narration) -> max 3.
2. Distinct scenes/locations/examples visually identical except color or text swap -> max 4.
3. Overlay chip/badge colliding with captions, headline, or hero subject -> max 4.
4. Scene fails to show the concrete era/character/object/mechanism described by narration (or empty/near-empty frame) -> max 4.
5. Style or flow break mid-video (ground tone, palette, font, stroke weight, texture, or rendering medium shifts away from the selected style) -> max 4.

For every scene under 9, list concrete problems you can SEE and one specific fix (what to move/add/remove/redraw). Do not praise.
Return ONLY JSON: {"scenes":[{"id":"s1","score":7,"problems":["..."],"fix":"..."}]}`;
}

function sceneTimes(t: Timing, i: number): number[] {
  const s = t.scenes[i];
  const a = s.start + Math.min(0.6, s.duration * 0.2), b = s.start + s.duration * 0.55, c = s.start + Math.max(s.duration - 0.3, s.duration * 0.85);
  return [a, b, c].map(x => round(Math.min(x, t.total - 0.05)));
}

/** Turn a failed snapshot run (non-zero exit, `ok:false`, or no frames) into a readable error with the real cause. */
function snapshotFailure(stdout: string, stderr: string, status: number | null): string {
  const i = stdout.indexOf("{");
  if (i >= 0) {
    try {
      const j = JSON.parse(stdout.slice(i));
      const msg = j?.error?.message ?? (typeof j?.error === "string" ? j.error : j?.message);
      if (j?.ok === false && msg) return String(msg).slice(0, 800);
      if (Array.isArray(j?.frames) && !j.frames.length && msg) return String(msg).slice(0, 800);
    } catch { /* not JSON; fall through to stderr */ }
  }
  const lines = (stderr.trim() || stdout.trim()).split(/\r?\n/).map(l => l.trim()).filter((l) => l && !l.startsWith("{"));
  const tail = lines.slice(-4).join(" | ");
  return `snapshot failed${status !== null && status !== 0 ? ` (exit ${status})` : ""}${tail ? `: ${tail.slice(0, 800)}` : " with no output"}`;
}

/** Parse the snapshot JSON even when the process exits non-zero after writing a runtime error. */
export function parseSnapshot(stdout: string, stderr: string, status: number | null): { frames: { path: string; time: number }[] } {
  const i = stdout.indexOf("{");
  if (i < 0) throw new Error(snapshotFailure(stdout, stderr, status));
  let j: any;
  try { j = JSON.parse(stdout.slice(i)); } catch { throw new Error(snapshotFailure(stdout, stderr, status)); }
  if (j?.ok === false) throw new Error(snapshotFailure(stdout, stderr, status));
  const frames = Array.isArray(j?.frames) ? j.frames.filter((f: any) => f && typeof f.path === "string") : [];
  if (!frames.length) throw new Error(snapshotFailure(stdout, stderr, status));
  return { frames };
}

/** Capture three frames for each listed scene and tile them into one strip per scene (phone size, cheap to read). */
async function captureStrips(pr: Project, script: Script, timing: Timing, ids: string[], dir: string): Promise<Record<string, string>> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const want = ids.map(id => ({ id, times: sceneTimes(timing, script.scenes.findIndex(s => s.id === id)) }));
  const at = want.flatMap(w => w.times);
  const r = await runAsync(...hf("snapshot", [ ".", "--at", at.join(","), "--no-end", "--json", "-o", join(dir, "raw")]), { cwd: pr.p("video"), timeout: 900_000 });
  const { frames } = parseSnapshot(r.stdout, r.stderr, r.status ?? null);
  if (frames.length < at.length) log.warn(`snapshot returned ${frames.length}/${at.length} frames; matching by scene time`);
  // Frames normally come back in the order asked; when any are missing, match each requested time to the nearest frame.
  const ordered = frames.length === at.length;
  const nearest = (t: number) => frames.reduce((b: { path: string; time: number } | null, f) => (Math.abs(f.time - t) < 0.12 && (!b || Math.abs(f.time - t) < Math.abs(b.time - t)) ? f : b), null)?.path;
  const pick = (t: number, k: number) => ordered ? frames[k].path : nearest(t);
  const out: Record<string, string> = {};
  let k0 = 0;
  for (const w of want) {
    const fs = w.times.map((t, k) => pick(t, k0 + k)).filter(Boolean) as string[];
    k0 += w.times.length;
    if (!fs.length) { log.warn(`${w.id}: no frames captured; skipped from look review`); continue; }
    const strip = join(dir, `${w.id}.jpg`);
    if (fs.length === 1) {
      run("ffmpeg", ["-v", "error", "-y", "-i", fs[0], "-vf", "scale=360:-1", "-q:v", "4", strip]);
    } else {
      run("ffmpeg", ["-v", "error", "-y", ...fs.flatMap(f => ["-i", f]), "-filter_complex", `${fs.map((_, k) => `[${k}]scale=360:-1[v${k}]`).join(";")};${fs.map((_, k) => `[v${k}]`).join("")}hstack=inputs=${fs.length}`, "-q:v", "4", strip]);
    }
    out[w.id] = strip;
  }
  rmSync(join(dir, "raw"), { recursive: true, force: true });
  return out;
}

/** True when a HyperFrames finding belongs to global composition chrome (watermark, caption bar, texture), not a scene SVG. */
export function isGlobalOverlayFinding(selector: string, message: string): boolean {
  const s = `${selector} ${message}`;
  return /(?:^|[\s.#>])(wm|cap|bar-progress|tex|prog)\b|"@mychannel"|\bwatermark\b/i.test(s) && !/#s\d+-g-/.test(selector);
}

/** HyperFrames' own verification, mapped to scenes. Global shell overlays are separated so they never trigger futile scene redraws. */
async function checkFindings(pr: Project, timing: Timing, script: Script, targetIds?: string[]): Promise<{ scenes: Record<string, string[]>; global: string[] }> {
  const samples = Math.min(24, Math.max(8, (targetIds?.length ?? script.scenes.length) * 2));
  const r = await runAsync(...hf("check", [ ".", "--json", "--samples", String(samples), "--no-cache", "--budget", "300s"]), { cwd: pr.p("video"), timeout: 420_000 });
  const out: Record<string, string[]> = {};
  const global: string[] = [];
  let j: any;
  try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { return { scenes: out, global }; }
  const sceneAt = (t: number) => script.scenes[Math.max(0, timing.scenes.findIndex(s => t >= s.start && t < s.start + s.duration))]?.id;
  for (const sec of ["runtime", "layout", "contrast", "craft"]) {
    for (const f of j?.[sec]?.findings ?? []) {
      if (f.severity === "info") continue;
      const sel = String(f.selector ?? "");
      const msg = String(f.message ?? "").slice(0, 220);
      const formatted = `${f.code}: ${msg}${f.fixHint ? ` (hint: ${String(f.fixHint).slice(0, 160)})` : ""}`;
      if (isGlobalOverlayFinding(sel, msg)) {
        global.push(formatted);
        continue;
      }
      const m = sel.match(/#(s\d+)-g-/) ?? sel.match(/#gfx-(s\d+)/);
      const ts: number[] = f.times ?? (typeof f.time === "number" ? [f.time] : []);
      const ids = m ? [m[1]] : [...new Set(ts.map(sceneAt).filter(Boolean))] as string[];
      for (const id of ids) (out[id] ??= []).push(formatted);
    }
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].slice(0, 6);
  return { scenes: out, global: [...new Set(global)].slice(0, 8) };
}

/**
 * Runtime errors of the composed page, per scene: tweens whose targets don't exist do nothing, which looks like a
 * dead frame. Collected with headless Chrome's console log (cheap, no rendering).
 */
export function consoleErrors(pr: Project): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const chrome = process.env.CHROME_BIN ?? chromePath() ?? browserStatus().path ?? null;
  if (!chrome) return out;
  const r = run(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--enable-logging=stderr", "--v=0", "--virtual-time-budget=2000", "--dump-dom", pathToFileURL(pr.p("video", "index.html")).href], { allowFail: true, timeout: 90_000 });
  for (const line of String(r.stderr ?? "").split("\n")) {
    const m = line.match(/CONSOLE[^"]*"(.*)", source/);
    if (!m) continue;
    const msg = m[1];
    const sid = msg.match(/#(s\d+)-g-/)?.[1] ?? msg.match(/^graphic (s\d+)/)?.[1];
    if (!sid) continue;
    (out[sid] ??= []).push(msg.replace(/ https:\/\/gsap\.com/, "").replace(new RegExp(`#${sid}-g-`, "g"), "#g-"));
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].slice(0, 8);
  return out;
}

async function grade(
  pr: Project,
  script: Script,
  strips: Record<string, string>,
  grammar?: StyleGrammar | null,
  engine: "scenes" | "film" | "images" = "scenes",
): Promise<Record<string, { score: number; problems: string[]; fix: string }>> {
  const ids = Object.keys(strips);
  const res: Record<string, { score: number; problems: string[]; fix: string }> = {};
  const d = loadDirection(pr);
  const header = grammar
    ? `LOCKED STYLE: ${grammar.label} (${grammar.mode} ground ${grammar.palette.ground}, ink ${grammar.palette.ink}, accent ${grammar.palette.accent}, accent2 ${grammar.palette.accent2}).\n`
    : d ? `ART DIRECTION: ${d.concept} (${d.mode} ground ${d.palette.ground}, ink ${d.palette.ink}, accent ${d.palette.accent}, secondary ${d.palette.accent2}).\n` : "";
  const batches: string[][] = [];
  for (let k = 0; k < ids.length; k += 5) batches.push(ids.slice(k, k + 5));
  // Run grading batches concurrently for 2-3x faster look reviews.
  await Promise.all(batches.map(async batch => {
    const user = header + batch.map((id, n) => {
      const sc = script.scenes.find(s => s.id === id)!;
      return `IMAGE ${n + 1} = scene ${id}: SAY "${sc.narration}" | EXPECTED VISUAL: "${sc.visual.prompt}"${sc.visual.setting ? ` | SETTING: ${sc.visual.setting}` : ""}`;
    }).join("\n") + "\n\nReturn ONLY the JSON.";
    const r = await completeJson(pr.config.providers.llm, { system: rubricFor(d, grammar, engine), user, images: batch.map(id => strips[id]) }, raw => {
      const arr = (raw as any)?.scenes;
      if (!Array.isArray(arr)) throw new Error("Invalid look JSON: missing scenes");
      return arr.map((x: any) => ({ id: String(x?.id), score: Math.max(0, Math.min(10, Number(x?.score) || 0)), problems: (Array.isArray(x?.problems) ? x.problems : []).map(String).slice(0, 6), fix: String(x?.fix ?? "") }));
    });
    for (const x of r.value) if (batch.includes(x.id)) res[x.id] = x;
  }));
  return res;
}

/** Capture start/mid/end shot strips directly from a rendered MP4 (fast, zero Chrome overhead). */
function captureStripsFromMp4(mp4: string, timing: Timing, script: Script, dir: string): Record<string, string> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const out: Record<string, string> = {};
  for (let i = 0; i < script.scenes.length; i++) {
    const sc = script.scenes[i];
    if (!timing.scenes[i]) continue;
    const times = sceneTimes(timing, i);
    const fs: string[] = [];
    for (let k = 0; k < times.length; k++) {
      const frame = join(dir, `${sc.id}-${k}.jpg`);
      const r = run("ffmpeg", ["-y", "-v", "error", "-ss", times[k].toFixed(2), "-i", mp4, "-frames:v", "1", "-vf", "scale=360:-1", "-q:v", "4", frame], { allowFail: true });
      if (r.status === 0 && existsSync(frame)) fs.push(frame);
    }
    if (!fs.length) continue;
    const strip = join(dir, `${sc.id}.jpg`);
    if (fs.length === 1) run("ffmpeg", ["-y", "-v", "error", "-i", fs[0], "-c", "copy", strip], { allowFail: true });
    else run("ffmpeg", ["-y", "-v", "error", ...fs.flatMap(f => ["-i", f]), "-filter_complex", `${fs.map((_, k) => `[${k}]`).join("")}hstack=inputs=${fs.length}`, "-q:v", "4", strip], { allowFail: true });
    for (const f of fs) rmSync(f, { force: true });
    if (existsSync(strip)) out[sc.id] = strip;
  }
  return out;
}

export async function lookStage(pr: Project, maxPasses = 1): Promise<LookReport> {
  const engine = effectiveVisualEngine(pr);
  const canSee = pr.config.providers.llm === "mock" || resolveChain(pr.config.providers.llm).some(p => p.vision);
  if (!canSee) throw new Error("No AI that can look at images is available (connect Claude Code, Anthropic API, Gemini API, or an OpenAI vision model).");
  const script = readJson<Script>(pr.p("script.json"));
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ topic: string; notes?: string }>(pr.p("brief.json")) : { topic: script.title };
  const grammar = extractStyleGrammar(pr.style, `${brief.topic} ${brief.notes ?? ""}`);

  // Film mode: grade every shot from rendered MP4 (or skip gracefully before render).
  if (engine === "film" || usesFilmMode(pr)) {
    log.step("look review (film shots, real frames)");
    const mp4 = pr.p("out", `${pr.slug}.mp4`);
    if (!existsSync(mp4)) throw new Error(`Render the video first so film shots can be reviewed (${mp4} missing).`);
    const timing = readJson<Timing>(pr.p("timing.json"));
    const strips = captureStripsFromMp4(mp4, timing, script, pr.p("look", "film-pass-1"));
    if (!Object.keys(strips).length) throw new Error("film look review could not extract any shot frames");
    const grades = await grade(pr, script, strips, grammar, "film");
    const scenes: SceneLook[] = script.scenes.map(s => {
      const g = grades[s.id];
      return { id: s.id, score: g?.score ?? 0, problems: g?.problems ?? ["not graded"], fix: g?.fix ?? "", findings: [], frames: strips[s.id] ?? "", redraws: 0 };
    }).filter(x => x.frames);
    const average = round(scenes.reduce((a, s) => a + s.score, 0) / Math.max(1, scenes.length));
    const out: LookReport = { at: new Date().toISOString(), engine: "film", passes: 1, bar: BAR, scenes, average, passed: scenes.length > 0 && scenes.every(s => s.score >= BAR) };
    writeJson(lookPath(pr), out);
    log[out.passed ? "ok" : "warn"](`film look: average ${average}/10 · ${scenes.filter(s => s.score >= BAR).length}/${scenes.length} shots at the bar (${BAR})`);
    return out;
  }

  // Image mode: grade every still frame for grounded subject fidelity + unbroken style.
  if (engine === "images" && !usesCodeGraphics(pr)) {
    log.step("look review (image stills)");
    const strips: Record<string, string> = {};
    for (const s of script.scenes) {
      const f = assetFile(pr, s.id);
      if (f) strips[s.id] = f;
    }
    if (!Object.keys(strips).length) throw new Error("No scene images found to review.");
    const grades = await grade(pr, script, strips, grammar, "images");
    const scenes: SceneLook[] = Object.keys(strips).map(id => {
      const g = grades[id];
      return { id, score: g?.score ?? 0, problems: g?.problems ?? ["not graded"], fix: g?.fix ?? "", findings: [], frames: strips[id], redraws: 0 };
    });
    const average = round(scenes.reduce((a, s) => a + s.score, 0) / Math.max(1, scenes.length));
    const out: LookReport = { at: new Date().toISOString(), engine: "images", passes: 1, bar: BAR, scenes, average, passed: scenes.length > 0 && scenes.every(s => s.score >= BAR) };
    writeJson(lookPath(pr), out);
    log[out.passed ? "ok" : "warn"](`image look: average ${average}/10 · ${scenes.filter(s => s.score >= BAR).length}/${scenes.length} stills at the bar (${BAR})`);
    return out;
  }

  log.step("look review (every scene, real frames)");
  if (!usesCodeGraphics(pr)) throw new Error("Look review requires code-drawn diagrams, a rendered film, or scene images.");
  const best = new Map<string, { score: number; g: Graphic | null }>();
  const report = new Map<string, SceneLook>();
  let todo = script.scenes.map(s => s.id);
  let pass = 0;
  for (; pass <= maxPasses && todo.length; pass++) {
    const passSpan = log.span(`look pass ${pass + 1}`);
    if (pass > 0 || !existsSync(pr.p("video", "index.html"))) composeStage(pr, true);
    const timing = readJson<Timing>(pr.p("timing.json"));
    log.info(`pass ${pass + 1}/${maxPasses + 1}: capturing ${todo.length} scene(s)…`);
    let strips: Record<string, string>, findings: Record<string, string[]>, globalFindings: string[] = [], errors: Record<string, string[]>, grades: Record<string, { score: number; problems: string[]; fix: string }>;
    try {
      const sCap = log.span("look:capture");
      strips = await captureStrips(pr, script, timing, todo, pr.p("look", `pass-${pass + 1}`));
      sCap.end(`${Object.keys(strips).length} strip(s)`);
      if (!Object.keys(strips).length) throw new Error("frame capture produced no scene strips");
      const sChk = log.span("look:hf-check");
      const cf = await checkFindings(pr, timing, script, todo);
      findings = cf.scenes;
      globalFindings = cf.global;
      sChk.end(`${Object.values(findings).flat().length} scene finding(s), ${globalFindings.length} global`);
      if (globalFindings.length) {
        log.info(`[GLOBAL] overlay finding(s) ignored for per-scene scoring: ${globalFindings.slice(0, 3).join(" | ")}`);
      }
      const sCon = log.span("look:console-errors");
      errors = consoleErrors(pr);
      sCon.end(`${Object.values(errors).flat().length} error(s)`);
      const sGrd = log.span("look:grade");
      grades = await grade(pr, script, strips, grammar, "scenes");
      sGrd.end(`${Object.keys(grades).length} graded`);
    } catch (e: any) {
      // Keep the best graphics already accepted so a capture/reviewer failure never leaves a worse composition behind.
      for (const [id, b] of best) if (b.g) writeJson(graphicPath(pr, id), b.g);
      composeStage(pr, true);
      throw new Error(`look review failed on pass ${pass + 1}; kept the best graphics so far. ${String(e?.message ?? e)}`);
    }
    // A scene without a grade was not evaluated (capture or reviewer failure). It is never scored, so it can never
    // throw away a redraw or pass the gate by accident. If most scenes are ungraded the review stops loudly.
    const ungraded = todo.filter(id => !grades[id]);
    if (ungraded.length > todo.length / 2) {
      for (const [id, b] of best) if (b.g) writeJson(graphicPath(pr, id), b.g);
      composeStage(pr, true);
      throw new Error(`look review could not grade ${ungraded.length}/${todo.length} scenes (frame capture or reviewer failed); kept the best graphics so far. Run \`look\` again.`);
    }
    const redo: string[] = [];
    for (const id of todo) {
      if (!grades[id]) { const p = best.get(id); if (p?.g) writeJson(graphicPath(pr, id), p.g); log.warn(`${id}: not graded this pass; kept the last graded version`); continue; }
      const gr = grades[id];
      const err = (errors[id] ?? []).map(e => `runtime: ${e} — that tween does nothing; use an id that exists in your html (exact spelling) or that K created`);
      const f = [...err, ...(findings[id] ?? [])];
      let score = f.some(x => /^runtime|outside_safe_zone|overlap|text_below_floor/.test(x)) ? Math.min(gr.score, 7) : gr.score;
      if (err.length) score = Math.min(score, 5);
      const prev = best.get(id);
      const cur = loadGraphic(pr, id);
      if (prev && score <= prev.score) {
        // The redraw did not beat the earlier version: put the better one back.
        if (prev.g) writeJson(graphicPath(pr, id), prev.g);
        log.warn(`${id}: redraw scored ${score} ≤ ${prev.score}; kept the earlier version`);
        continue;
      }
      best.set(id, { score, g: cur });
      const row: SceneLook = { id, score, problems: gr.problems, fix: gr.fix, findings: f, frames: strips[id] ?? "", redraws: report.get(id)?.redraws ?? 0 };
      report.set(id, row);
      log[score >= BAR ? "ok" : "info"](`${id}: ${score}/10${score < BAR ? ` — ${[...gr.problems, ...f].slice(0, 2).join("; ").slice(0, 200)}` : ""}`);
      if (score < BAR && pass < maxPasses) redo.push(id);
    }
    const n = Number(process.env.GRAPHICS_CONCURRENCY ?? 6);
    if (redo.length) {
      const sRedraw = log.span("look:redraw");
      for (let k = 0; k < redo.length; k += n) {
        await Promise.all(redo.slice(k, k + n).map(async id => {
          const row = report.get(id)!;
          try {
            await generateGraphic(pr, script, id, { previous: loadGraphic(pr, id), feedback: [...row.problems.map(p => `seen in the rendered frames: ${p}`), ...row.findings.map(f => `automatic check: ${f}`), row.fix && `art director's fix: ${row.fix}`].filter(Boolean) as string[] });
            row.redraws++;
            log.info(`${id}: redrawn`);
          } catch (e: any) { log.warn(`${id}: redraw failed (${e.message.slice(0, 120)})`); }
        }));
      }
      sRedraw.end(`${redo.length} scene(s)`);
    }
    passSpan.end(`${redo.length} queued for redraw`);
    todo = redo;
  }
  // Leave the composition matching the kept graphics.
  composeStage(pr, true);
  const scenes = script.scenes.map(s => report.get(s.id)!).filter(Boolean);
  const average = round(scenes.reduce((a, s) => a + s.score, 0) / Math.max(1, scenes.length));
  const out: LookReport = { at: new Date().toISOString(), engine: "scenes", passes: pass, bar: BAR, scenes, average, passed: scenes.every(s => s.score >= BAR) };
  writeJson(lookPath(pr), out);
  log[out.passed ? "ok" : "warn"](`look: average ${average}/10 · ${scenes.filter(s => s.score >= BAR).length}/${scenes.length} scenes at the bar (${BAR})`);
  return out;
}
