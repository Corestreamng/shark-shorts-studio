import { existsSync, statSync } from "node:fs";
import { hasAudioStream, measureLufs, probeDuration, probeVideo } from "../lib/media.ts";
import { ensureDir, log, readJson, round, run, writeJson } from "../lib/util.ts";
import { assetSource, isFresh, nodeInputs, plan, record } from "../engine/graph.ts";
import { fixPlan, loadReview } from "../engine/review.ts";
import { loadFilmMeta, usesFilmMode } from "./film.ts";
import { detectNarrativeMode, loadBlueprint, targetRangeOf } from "./blueprint.ts";
import { extractStyleGrammar } from "../styles/grammar.ts";
import { depthProfileOf, runSceneGates } from "../engine/scene-gates.ts";
import { cleanPace, paceOf } from "./pace.ts";
import { effectiveVisualEngine, type Brief, type Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

/** Where the problem lives, so the app can jump straight to the field to edit (backtrace from failure to source). */
export interface Target { scenes?: string[]; field?: "hook" | "cta" | "title" | "narration" | "onScreen" | "visual" | "styleBible" | "voice" | "pipeline" }
export interface Check { name: string; level: "pass" | "warn" | "fail"; detail: string; target?: Target; /** instruction for a one-click LLM fix */ fix?: string }

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean).join(" ");

/** Script-level checks: retention + originality hygiene. Pure function, unit-tested. */
export function scriptChecks(script: Script, timing: Timing | null, maxHook: number, range: [number, number]): Check[] {
  const c: Check[] = [];
  const add = (name: string, ok: boolean, detail: string, o: { level?: "warn" | "fail"; target?: Target; fix?: string } = {}) =>
    c.push({ name, level: ok ? "pass" : (o.level ?? "warn"), detail, ...(ok ? {} : { target: o.target, fix: o.fix }) });

  const hw = words(script.hook);
  add("hook-length", hw <= 10, `hook is ${hw} words (<= 10 so it lands in ~3s)`, { target: { field: "hook", scenes: [script.scenes[0].id] }, fix: "Rewrite the hook to at most 9 words, keeping the payoff or surprise. Keep scene 1 opening with the new hook." });
  add("hook-first", norm(script.scenes[0].narration).startsWith(norm(script.hook).slice(0, 12)), "scene 1 should open with the hook", { target: { field: "narration", scenes: [script.scenes[0].id] }, fix: "Make scene 1's narration open with the hook text exactly." });
  add("no-generic-opener", !/^(hey guys|hi guys|hello everyone|in this video|welcome back|today we)/i.test(script.hook), "avoid filler openers", { target: { field: "hook" }, fix: "Replace the filler opener with a hook that states the payoff or a surprising claim." });
  const midRange = Math.round((range[0] + range[1]) / 2);
  const profile = depthProfileOf(midRange);
  const sceneWordLimit = profile === "deep-lesson" ? 72 : profile === "deep-short" ? 36 : 26;
  const maxVisualSec = profile === "deep-lesson" ? 45 : profile === "deep-short" ? 16 : 8;
  const long = script.scenes.filter(s => words(s.narration) > sceneWordLimit);
  add("scene-pacing", long.length === 0, long.length ? `scenes too wordy: ${long.map(s => s.id).join(", ")}` : `every scene <= ${sceneWordLimit} words`, { target: { field: "narration", scenes: long.map(s => s.id) }, fix: `Tighten the narration of these scenes to at most ${Math.round(sceneWordLimit * 0.8)} words each without losing the meaning.` });
  add("scene-count", script.scenes.length >= 4, `${script.scenes.length} scenes (>= 4 keeps visual change frequent)`);
  const motions = new Set(script.scenes.map(s => s.visual.motion ?? "auto"));
  add("motion-variety", motions.size >= 2 || script.scenes.length < 3, "vary camera motion across scenes", { target: { field: "visual" } });
  add("cta-not-begging", !/(like and subscribe|smash that|don't forget to)/i.test(script.cta), "CTA should be a question or loop, not a plea", { target: { field: "cta" }, fix: "Replace the call to action with one short question or a line that loops back to the hook." });
  add("mock-script", !script.title.startsWith("[mock]"), "script is a [mock] placeholder — not publishable", { level: "fail", target: { field: "title" } });
  // Continuity locks: looks that must stay identical across scenes.
  const locks = script.locks ?? [];
  if (script.format !== "howto") add("locks-declared", locks.length > 0, locks.length ? `${locks.length} continuity lock(s) declared` : "no continuity locks — characters and places may change look between scenes",
    { target: { field: "locks" }, fix: "Add a lock (id, label, fixed look phrase) for every recurring character, creature and the main location, and list each lock id in visual.uses for the scenes that show it." });
  if (locks.length) {
    const missing = script.scenes.filter(sc => locks.some(l => new RegExp(`\\b${l.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(sc.visual.prompt) && !(sc.visual.uses ?? []).includes(l.id))).map(sc => sc.id);
    add("locks-attached", missing.length === 0, missing.length ? `scene(s) ${missing.join(", ")} mention a locked name but don't attach its lock` : "every mention of a locked name has its lock attached",
      { target: { field: "locks", scenes: missing }, fix: "In the listed scenes, add the matching lock id to visual.uses and remove any re-description of that look from visual.prompt." });
    const unused = locks.filter(l => !script.scenes.some(sc => (sc.visual.uses ?? []).includes(l.id))).map(l => l.label);
    add("locks-used", unused.length === 0, unused.length ? `lock(s) never used: ${unused.join(", ")}` : "all locks are used", { target: { field: "locks" }, fix: `Attach the unused lock(s) (${unused.join(", ")}) to the scenes that show them, or remove them.` });
  }
  if (script.realisticAI) add("ai-disclosure-flagged", true, "realistic AI content → set the 'altered or synthetic' toggle on upload");
  if (timing) {
    add("duration-range", timing.total >= range[0] && timing.total <= range[1], `${timing.total.toFixed(1)}s (target ${range[0]}-${range[1]}s)`,
      { target: { field: "narration" }, fix: timing.total < range[0] ? `Add one or two concrete beats so the video runs about ${range[0] + 5} seconds.` : `Trim the weakest scene or tighten narration so the video runs under ${range[1]} seconds.` });
    add("hook-timing", timing.scenes[0].duration <= maxHook + 3, `scene 1 lasts ${timing.scenes[0].duration.toFixed(1)}s`, { target: { field: "narration", scenes: [timing.scenes[0].id] }, fix: "Shorten scene 1's narration so the hook lands in about 3 seconds." });
    const longest = timing.scenes.reduce((a, b) => (b.duration > a.duration ? b : a));
    add("visual-change-rate", longest.duration <= maxVisualSec, `longest single visual ${longest.duration.toFixed(1)}s (<= ${maxVisualSec}s)`, { target: { field: "narration", scenes: [longest.id] }, fix: `Split or tighten scene ${longest.id} so no single picture stays on screen longer than ${Math.max(6, Math.round(maxVisualSec * 0.8))} seconds.` });
    // Accuracy guard: the audio/captions must be built from the CURRENT narration.
    const spoken = norm(timing.words.map(w => w.text).join(" "));
    const written = norm(script.scenes.map(s => s.narration).join(" "));
    add("audio-matches-script", spoken === written, spoken === written ? "voice and captions match the current script word-for-word" : "voice/captions were built from different text than the current script", { level: "fail", target: { field: "voice", scenes: [] } });
  }
  return c;
}

/** Luma 0-255 of a single frame, via a 1x1 gray downscale. */
function frameLuma(mp4: string, t: number): number | null {
  // Brightest region, not the mean: a dark art direction with sparse line art has a low average but is not black.
  const r = run("ffmpeg", ["-v", "error", "-ss", t.toFixed(2), "-i", mp4, "-frames:v", "1", "-vf", "scale=36:64:flags=area,format=gray", "-f", "rawvideo", "-"], { allowFail: true });
  const buf = Buffer.from(r.stdout, "latin1");
  if (!buf.length) return null;
  const v = [...buf].sort((x, y) => y - x);
  return v[Math.floor(v.length * 0.01)];   // 99th percentile: ignores a stray hot pixel
}

export function qaStage(pr: Project, force = false): boolean {
  log.step("qa");
  const script = readJson<Script>(pr.p("script.json"));
  const timing = readJson<Timing>(pr.p("timing.json"));
  const inputs = nodeInputs(pr, "qa");
  const checks = scriptChecks(script, timing, pr.format.maxHookSeconds, targetRangeOf(pr, existsSync(pr.p("brief.json")) ? readJson<Brief>(pr.p("brief.json")) : undefined));
  const brief = existsSync(pr.p("brief.json")) ? readJson<Brief>(pr.p("brief.json")) : { format: pr.format.id, topic: script.title };
  const mode = detectNarrativeMode(pr.format.id, brief.topic, brief.notes, brief.narrativeMode ?? pr.narrativeMode);
  const grammar = extractStyleGrammar(pr.style, `${brief.topic} ${brief.notes ?? ""}`);
  const range = targetRangeOf(pr, brief);
  const profile = depthProfileOf(Math.round((range[0] + range[1]) / 2));
  const wps = paceOf(pr.config, pr.style?.delivery ?? undefined).wordsPerSecond || cleanPace(pr.style?.delivery ?? undefined).wordsPerSecond;
  for (const g of runSceneGates(script, { mode, grammar, range, topic: brief.topic, notes: brief.notes, wps, timing, blueprint: loadBlueprint(pr) })) {
    checks.push({
      name: `gate-${g.name}`,
      level: g.level,
      detail: g.detail,
      ...(g.level !== "pass" ? { target: { field: g.name === "demo-noun-leak" || g.name === "scene-grounding" || g.name === "visual-diversity" ? "visual" : "narration", ...(g.scenes.length ? { scenes: g.scenes } : {}) }, fix: g.fixInstruction } : {}),
    });
  }
  const mp4 = pr.p("out", `${pr.slug}.mp4`);
  const add = (name: string, ok: boolean, detail: string, level: "warn" | "fail" = "fail", target?: Target) =>
    checks.push({ name, level: ok ? "pass" : level, detail, ...(ok ? {} : { target }) });

  // Independent quality review (optional but recommended before posting).
  const rv = loadReview(pr);
  if (!rv) add("review-run", false, "run the quality review before posting", "warn", { field: "pipeline" });
  else if (!rv.fresh) add("review-fresh", false, "the script changed since the last quality review — run it again", "warn", { field: "pipeline" });
  else {
    if (rv.claims.some(c => c.status !== "fiction") && rv.factCheck !== "web")
      add("facts-web-checked", false, "facts were judged from the AI's memory only, not checked against sources — connect a web-capable AI (Claude Code, Anthropic API, or Gemini API) to verify sources", "fail", { field: "pipeline" });
    const fp = fixPlan(rv);
    add("review-verdict", rv.verdict === "PASS", `${rv.total}/100 · ${rv.issues.filter(i => i.severity === "blocker").length} blocker(s) · ${fp.count} major+ issue(s)`, "warn", { field: "narration", scenes: fp.scenes, ...(fp.count ? {} : {}) });
    if (rv.verdict !== "PASS" && fp.count) checks[checks.length - 1].fix = fp.instruction;
  }

  // The rendered video must reflect the current script: nothing upstream of render may be stale.
  const upstream = plan(pr).nodes.filter(n => ["voice", "mix", "visual", "compose", "render"].includes(n.kind) && (n.status === "stale" || n.status === "missing"));
  add("video-up-to-date", upstream.length === 0, upstream.length ? `out of date: ${upstream.slice(0, 4).map(n => n.label).join(", ")}` : "video reflects the current script", "fail", { field: "pipeline" });

  if (!existsSync(mp4)) add("file-exists", false, `missing ${mp4}`, "fail", { field: "pipeline" });
  else {
    const v = probeVideo(mp4), dur = probeDuration(mp4), mb = statSync(mp4).size / 1e6;
    add("resolution", v.width === pr.config.video.width && v.height === pr.config.video.height, `${v.width}x${v.height} (want ${pr.config.video.width}x${pr.config.video.height})`);
    add("duration-matches", Math.abs(dur - timing.total) < 0.6, `video ${dur.toFixed(2)}s vs plan ${timing.total}s`);
    if (usesFilmMode(pr)) {
      const fm = loadFilmMeta(pr);
      add("film-runtime", !!fm?.probeOk, fm ? `continuous template film (${fm.probeSummary}, ${fm.attempts} attempt${fm.attempts === 1 ? "" : "s"})` : "continuous film metadata missing — regenerate visuals", fm?.probeOk ? "warn" : "fail", { field: "visual" });
    }
    if (effectiveVisualEngine(pr) === "images") {
      const missing = script.scenes.filter(sc => !assetSource(pr, sc.id)).map(sc => sc.id);
      add("placeholder-art", missing.length === 0, missing.length ? `missing real pictures for ${missing.join(", ")} — add pictures, generate them, or switch to a drawn look` : "every scene has an uploaded or generated picture", "fail", { field: "visual", scenes: missing });
    }
    if (pr.style?.graphics === "code" || usesFilmMode(pr)) {
      const lk = existsSync(pr.p("look.json")) ? readJson<{ passed: boolean; average: number; scenes: { id: string; score: number }[] }>(pr.p("look.json")) : null;
      add("look-review", !!lk?.passed, lk ? `visuals average ${lk.average}/10; below 8: ${lk.scenes.filter(s => s.score < 8).map(s => `${s.id} (${s.score})`).join(", ") || "none"}` : "run the look review (every scene graded from real frames)", "warn");
    }
    if (profile !== "deep-lesson") {
      add("platform-length", dur <= 180, `${dur.toFixed(1)}s (YouTube Shorts allow up to 3 min; TikTok/Reels longer)`, "warn", { field: "narration" });
    }
    add("has-audio", hasAudioStream(mp4), "audio stream present");
    const lufs = measureLufs(mp4);
    add("loudness", lufs !== null && Math.abs(lufs - pr.config.audio.targetLufs) <= 2.5,
      lufs === null ? "no measurable audio (silent voice engine?)" : `${lufs.toFixed(1)} LUFS (target ${pr.config.audio.targetLufs} ±2.5)`, "warn", { field: "voice" });
    add("file-size", mb < 250, `${mb.toFixed(1)} MB`, "warn");
    // Look at the actual pixels: one frame per scene, saved as a thumbnail the app links back to its script line.
    ensureDir(pr.p("out", "frames"));
    const dark: string[] = [];
    for (const sc of timing.scenes) {
      const mid = sc.start + sc.duration / 2;
      run("ffmpeg", ["-y", "-v", "error", "-ss", mid.toFixed(2), "-i", mp4, "-frames:v", "1", "-vf", "scale=360:-1", pr.p("out", "frames", `${sc.id}.jpg`)], { allowFail: true });
      const l = frameLuma(mp4, mid);
      if (l !== null && l < 24) dark.push(sc.id);
    }
    const first = frameLuma(mp4, 0.05);
    add("first-frame", first !== null && first >= 24, first === null ? "could not read frame 0" : first < 24 ? "frame 0 is black — platforms use it as the thumbnail" : "frame 0 is visible (good thumbnail)", "warn", { field: "pipeline" });
    add("scene-frames", dark.length === 0, dark.length ? `scene(s) render black: ${dark.join(", ")}` : `checked ${timing.scenes.length} scene frames`, "fail", { field: "visual", scenes: dark });
  }
  writeJson(pr.p("qa.json"), { at: new Date().toISOString(), checks, frames: timing.scenes.map(s => ({ scene: s.id, start: round(s.start), duration: round(s.duration) })) });
  record(pr, "qa", inputs);
  for (const k of checks) (k.level === "pass" ? log.ok : log.warn)(`${k.level.toUpperCase().padEnd(4)} ${k.name}: ${k.detail}`);
  const fails = checks.filter(k => k.level === "fail").length;
  fails ? log.warn(`${fails} blocking issue(s) — not ready to publish`) : log.ok("ready to publish (review warnings)");
  return fails === 0;
}
export { isFresh };
