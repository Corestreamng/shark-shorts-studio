/**
 * Look review: the frame-level quality gate for code-drawn graphics.
 *
 * Every pass renders real frames of EVERY scene (start, middle, end), runs HyperFrames' own `check` (safe areas,
 * overlaps, contrast, type floor, dead/blank stretches), and has a vision model grade each scene against a fixed
 * rubric. Scenes below the bar are redrawn with the findings, the critique and their previous code. A redraw is kept
 * only if its next grade is higher (ratchet): iterating can never make a scene look worse.
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { log, readJson, round, run, runAsync, writeJson } from "../lib/util.ts";
import { completeJson } from "../providers/llm.ts";
import { composeStage } from "./compose.ts";
import { generateGraphic, graphicPath, loadGraphic, usesCodeGraphics, type Graphic } from "./graphics.ts";
import type { Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

export interface SceneLook { id: string; score: number; problems: string[]; fix: string; findings: string[]; frames: string; redraws: number }
export interface LookReport { at: string; passes: number; bar: number; scenes: SceneLook[]; average: number; passed: boolean }

export const lookPath = (pr: Project) => pr.p("look.json");
export const loadLook = (pr: Project): LookReport | null => (existsSync(lookPath(pr)) ? readJson<LookReport>(lookPath(pr)) : null);

const BAR = 8;

const RUBRIC = `You are the art director of a top science/tech explainer channel (black stage, thin precise linework, live-drawn diagrams, serif read-along captions at the top). You grade rendered frames of ONE video, scene by scene.
Each image is one scene: three frames side by side (scene start, middle, end) at phone size. Under each image you get what the narrator says in that scene.

Score each scene 0-10 against this bar (a 10 is indistinguishable from the best channels in the genre):
- Explains: the drawing shows the exact thing being said, literally, with labels; a viewer with the sound off would follow.
- Composition: one clear focal point; balanced in the frame; uses the space between the captions (top) and the bottom UI area; nothing cramped, clipped, overlapping or floating meaninglessly.
- Craft: crisp thin lines, consistent palette (warm white, amber for the focus, cyan secondary, dim greys), legible type (mono labels, serif values), real axes/scales where data is shown.
- Life: something visibly changes between start, middle and end (drawn on, moved, counted, revealed). A static frame is at most 5.
- Continuity: feels like part of the same film as its neighbours.
Hard caps: any text clipped, overlapping other text, or unreadably small → max 5. Empty or near-empty frame → max 3. Diagram contradicts the narration → max 4.
For every scene under 9, list concrete problems you can SEE and one specific fix (what to move/add/remove/redraw, with coordinates or sizes when useful). Do not praise.
Return ONLY JSON: {"scenes":[{"id":"s1","score":7,"problems":["..."],"fix":"..."}]}`;

function sceneTimes(t: Timing, i: number): number[] {
  const s = t.scenes[i];
  const a = s.start + Math.min(0.6, s.duration * 0.2), b = s.start + s.duration * 0.55, c = s.start + Math.max(s.duration - 0.3, s.duration * 0.85);
  return [a, b, c].map(x => round(Math.min(x, t.total - 0.05)));
}

/** Capture three frames for each listed scene and tile them into one strip per scene (phone size, cheap to read). */
async function captureStrips(pr: Project, script: Script, timing: Timing, ids: string[], dir: string): Promise<Record<string, string>> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const want = ids.map(id => ({ id, times: sceneTimes(timing, script.scenes.findIndex(s => s.id === id)) }));
  const at = want.flatMap(w => w.times);
  const r = await runAsync("npx", ["hyperframes", "snapshot", ".", "--at", at.join(","), "--no-end", "--json", "-o", join(dir, "raw")], { cwd: pr.p("video"), timeout: 900_000 });
  const j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  const frames: { path: string; time: number }[] = j.frames ?? [];
  const out: Record<string, string> = {};
  for (const w of want) {
    const fs = w.times.map(t => frames.find(f => Math.abs(f.time - t) < 0.01)?.path).filter(Boolean) as string[];
    if (!fs.length) continue;
    const strip = join(dir, `${w.id}.jpg`);
    run("ffmpeg", ["-v", "error", "-y", ...fs.flatMap(f => ["-i", f]), "-filter_complex", `${fs.map((_, k) => `[${k}]scale=360:-1[v${k}]`).join(";")};${fs.map((_, k) => `[v${k}]`).join("")}hstack=inputs=${fs.length}`, "-q:v", "4", strip]);
    out[w.id] = strip;
  }
  rmSync(join(dir, "raw"), { recursive: true, force: true });
  return out;
}

/** HyperFrames' own verification, mapped to scenes. Only findings a redraw can fix are kept. */
async function checkFindings(pr: Project, timing: Timing, script: Script): Promise<Record<string, string[]>> {
  const r = await runAsync("npx", ["hyperframes", "check", ".", "--json", "--samples", String(Math.min(40, script.scenes.length * 2)), "--no-cache", "--budget", "300s"], { cwd: pr.p("video"), timeout: 420_000 });
  const out: Record<string, string[]> = {};
  let j: any;
  try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { return out; }
  const sceneAt = (t: number) => script.scenes[Math.max(0, timing.scenes.findIndex(s => t >= s.start && t < s.start + s.duration))]?.id;
  for (const sec of ["runtime", "layout", "contrast", "craft"]) {
    for (const f of j?.[sec]?.findings ?? []) {
      if (f.severity === "info") continue;
      const sel = String(f.selector ?? "");
      const m = sel.match(/#(s\d+)-g-/) ?? sel.match(/#gfx-(s\d+)/);
      const ts: number[] = f.times ?? (typeof f.time === "number" ? [f.time] : []);
      const ids = m ? [m[1]] : [...new Set(ts.map(sceneAt).filter(Boolean))] as string[];
      for (const id of ids) (out[id] ??= []).push(`${f.code}: ${String(f.message).slice(0, 220)}${f.fixHint ? ` (hint: ${String(f.fixHint).slice(0, 160)})` : ""}`);
    }
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].slice(0, 6);
  return out;
}

async function grade(pr: Project, script: Script, strips: Record<string, string>): Promise<Record<string, { score: number; problems: string[]; fix: string }>> {
  const ids = Object.keys(strips);
  const res: Record<string, { score: number; problems: string[]; fix: string }> = {};
  for (let k = 0; k < ids.length; k += 5) {
    const batch = ids.slice(k, k + 5);
    const user = batch.map((id, n) => `IMAGE ${n + 1} = scene ${id}: "${script.scenes.find(s => s.id === id)!.narration}"`).join("\n") + "\n\nReturn ONLY the JSON.";
    const r = await completeJson(pr.config.providers.llm, { system: RUBRIC, user, images: batch.map(id => strips[id]) }, raw => {
      const arr = (raw as any)?.scenes;
      if (!Array.isArray(arr)) throw new Error("Invalid look JSON: missing scenes");
      return arr.map((x: any) => ({ id: String(x?.id), score: Math.max(0, Math.min(10, Number(x?.score) || 0)), problems: (Array.isArray(x?.problems) ? x.problems : []).map(String).slice(0, 6), fix: String(x?.fix ?? "") }));
    });
    for (const x of r.value) if (batch.includes(x.id)) res[x.id] = x;
  }
  return res;
}

export async function lookStage(pr: Project, maxPasses = 2): Promise<LookReport> {
  log.step("look review (every scene, real frames)");
  if (!usesCodeGraphics(pr)) throw new Error("Look review grades code-drawn diagrams; pick a diagram art style (e.g. night-lab).");
  const script = readJson<Script>(pr.p("script.json"));
  const best = new Map<string, { score: number; g: Graphic | null }>();
  const report = new Map<string, SceneLook>();
  let todo = script.scenes.map(s => s.id);
  let pass = 0;
  for (; pass <= maxPasses && todo.length; pass++) {
    composeStage(pr, true);
    const timing = readJson<Timing>(pr.p("timing.json"));
    log.info(`pass ${pass + 1}: capturing ${todo.length} scene(s)…`);
    const strips = await captureStrips(pr, script, timing, todo, pr.p("look", `pass-${pass + 1}`));
    const findings = await checkFindings(pr, timing, script);
    const grades = await grade(pr, script, strips);
    const redo: string[] = [];
    for (const id of todo) {
      const gr = grades[id] ?? { score: 0, problems: ["the reviewer returned no grade"], fix: "" };
      const f = findings[id] ?? [];
      const score = f.some(x => /^runtime|outside_safe_zone|overlap|text_below_floor/.test(x)) ? Math.min(gr.score, 7) : gr.score;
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
    for (const id of redo) {
      const row = report.get(id)!;
      try {
        await generateGraphic(pr, script, id, { previous: loadGraphic(pr, id), feedback: [...row.problems.map(p => `seen in the rendered frames: ${p}`), ...row.findings.map(f => `automatic check: ${f}`), row.fix && `art director's fix: ${row.fix}`].filter(Boolean) as string[] });
        row.redraws++;
        log.info(`${id}: redrawn`);
      } catch (e: any) { log.warn(`${id}: redraw failed (${e.message.slice(0, 120)})`); }
    }
    todo = redo;
  }
  // Leave the composition matching the kept graphics.
  composeStage(pr, true);
  const scenes = script.scenes.map(s => report.get(s.id)!).filter(Boolean);
  const average = round(scenes.reduce((a, s) => a + s.score, 0) / Math.max(1, scenes.length));
  const out: LookReport = { at: new Date().toISOString(), passes: pass, bar: BAR, scenes, average, passed: scenes.every(s => s.score >= BAR) };
  writeJson(lookPath(pr), out);
  log[out.passed ? "ok" : "warn"](`look: average ${average}/10 · ${scenes.filter(s => s.score >= BAR).length}/${scenes.length} scenes at the bar (${BAR})`);
  return out;
}
