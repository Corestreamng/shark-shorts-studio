/**
 * The five steps of making a video, each with a plain-language goal, what is needed from the person, and a
 * "ready to move on?" checklist. One source of truth: the app (GET /projects/:slug/checklist) and the CLI
 * (`status`, `next`) both read this, so they can never disagree.
 *
 * Wording rule: written for someone who has never made a video. No "render", "stale", "hash", "scene lock", "TTS", "LLM".
 * Technical detail belongs in the app's collapsed "Details" and in the CLI.
 */
import { loadReview } from "./review.ts";
import { existsSync } from "node:fs";
import { loadLedger, factDebt } from "./ledger.ts";
import { assetFile, plan, readScript } from "./graph.ts";
import { runDoctor } from "../lib/doctor.ts";
import { paceOf } from "../pipeline/pace.ts";
import { readJson } from "../lib/util.ts";
import { effectiveVisualEngine, type Project } from "../project.ts";
import type { Script, Timing } from "../types.ts";

export type StepId = "script" | "voice" | "pictures" | "video" | "publish";
export const STEP_ORDER: StepId[] = ["script", "voice", "pictures", "video", "publish"];
export type ItemStatus = "ready" | "attention" | "blocked" | "todo";

/** What the person (or `next`) can do to fix an item: run a stage, or go to another step. */
export type Fix = { label: string; action: "run"; stage: "script" | "voice" | "visuals" | "build" | "review" } | { label: string; action: "go"; step: StepId; view?: "review" } | { label: string; action: "install-voice" };

export interface CheckItem { id: string; label: string; status: ItemStatus; required: boolean; detail?: string; fix?: Fix }
export interface StepView {
  id: StepId; number: number; title: string;
  /** One sentence: what happens on this step. */
  goal: string;
  /** The one to three decisions that are the person's to make. */
  yourTurn: { text: string; required: boolean }[];
  items: CheckItem[];
  /** All required items are ready and nothing is blocked: safe to move on. */
  ready: boolean;
  readyCount: number; total: number;
  status: "todo" | "partial" | "done" | "attention";
  /** What the Next button does, in plain words. */
  next: { label: string; kind: "go" | "run" | "install-voice" | "none"; target?: StepId; stage?: string; because?: string };
}
/** Roughly how long each part will take to say, for the storyboard's length bar. */
export interface Estimate { perScene: { id: string; seconds: number }[]; total: number; target: [number, number] }
export interface Checklist { steps: StepView[]; current: StepId; allDone: boolean; estimate: Estimate | null }

/** Everything the checklist needs, as plain data, so it can be tested without a project on disk. */
export interface ChecklistInput {
  topic: string;
  script: Pick<Script, "hook" | "scenes" | "realisticAI"> | null;
  targetSeconds: [number, number];
  wordsPerSecond: number;
  timingTotal: number | null;
  /** Measured seconds per scene, from the last time the voice was made. */
  timingScenes?: { id: string; duration: number }[];
  nodes: { kind: string; status: string }[];
  /** QA results by check name; null = QA hasn't run. */
  qa: { name: string; level: "pass" | "warn" | "fail"; detail?: string }[] | null;
  facts: { total: number; false: number; unverified: number; unchecked: number; claims: number } | null;
  voice: { ok: boolean; engine: string; installable: boolean };
  review?: { total: number; passed: boolean; issues: number } | null;
  lookLabel: string | null;
  lookScore: { average: number; passed: boolean } | null;
  hasDirection: boolean;
  usesCodeDrawing: boolean;
  missingVideoClips?: number;
  hasPublishKit: boolean;
  busy?: boolean;
}

const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fmtSec = (n: number) => n >= 60 ? `${Math.floor(n / 60)} min ${Math.round(n % 60)} s` : `${Math.round(n)} s`;

function nodeProgress(nodes: ChecklistInput["nodes"], kinds: string[]) {
  const ns = nodes.filter(n => kinds.includes(n.kind));
  const done = ns.filter(n => ["fresh", "pinned", "source"].includes(n.status)).length;
  return { total: ns.length, done, anyStale: ns.some(n => n.status === "stale") };
}

function lengthItem(sec: number | null, target: [number, number], estimated: boolean): CheckItem {
  if (sec === null) return { id: "length", label: "Length fits", status: "todo", required: false };
  const [lo, hi] = target;
  const ok = sec >= lo * 0.9 && sec <= hi * 1.1;
  return { id: "length", label: "Length fits", status: ok ? "ready" : "attention", required: false,
    detail: ok ? `${estimated ? "About " : ""}${fmtSec(sec)}, right for this kind of video` : `${estimated ? "About " : ""}${fmtSec(sec)}. This kind of video works best at ${fmtSec(lo)} to ${fmtSec(hi)}.` };
}

export function buildChecklist(i: ChecklistInput): Checklist {
  const hasScript = !!i.script && i.script.scenes.length > 0;
  const steps: StepView[] = [];
  const pv = nodeProgress(i.nodes, ["compose", "render"]);
  const videoMade = pv.total > 0 && pv.done === pv.total;
  // Quality results only count for the video they were made from: an out-of-date video's old results are not shown as good news.
  const qaNow = videoMade ? i.qa : null;

  // 1. Script
  {
    const items: CheckItem[] = [];
    items.push({ id: "topic", label: "Topic is set", status: i.topic.trim() ? "ready" : "todo", required: true, detail: i.topic.trim() ? i.topic : "Say what the video is about." });
    items.push({ id: "written", label: "Script is written", status: hasScript ? "ready" : "todo", required: true,
      detail: hasScript ? `${plural(i.script!.scenes.length, "part")}, ${plural(i.script!.scenes.reduce((s, sc) => s + words(sc.narration), 0), "word")}` : "Nothing written yet.",
      fix: hasScript ? undefined : { label: "Write my script", action: "run", stage: "script" } });
    if (hasScript) {
      const f = i.facts;
      if (!f || f.claims === 0) items.push({ id: "facts", label: "Facts are checked", status: "ready", required: false, detail: "No factual claims to check" });
      else if (f.false > 0) items.push({ id: "facts", label: "Facts are checked", status: "blocked", required: false, detail: `${plural(f.false, "line")} look wrong and should be fixed`, fix: { label: "Check the facts", action: "run", stage: "review" } });
      else if (f.unverified + f.unchecked > 0) items.push({ id: "facts", label: "Facts are checked", status: "attention", required: false, detail: f.unchecked === f.claims ? "Not checked yet" : `${plural(f.unverified + f.unchecked, "line")} still need a source`, fix: { label: "Check the facts", action: "run", stage: "review" } });
      else items.push({ id: "facts", label: "Facts are checked", status: "ready", required: false, detail: `All ${plural(f.claims, "claim")} have a source` });
      if (i.review && !i.review.passed) items.push({ id: "review", label: "Quality review", status: "attention", required: false,
        detail: `Scored ${i.review.total}/100 with ${plural(i.review.issues, "thing")} to look at`, fix: { label: "See what to fix", action: "go", step: "script", view: "review" } });
      const hw = words(i.script!.hook);
      items.push({ id: "hook", label: "Opening line grabs attention", status: hw <= 10 ? "ready" : "attention", required: false, detail: hw <= 10 ? `"${i.script!.hook}"` : `The first line is ${hw} words. Shorter lands better.` });
      const est = i.script!.scenes.reduce((s, sc) => s + words(sc.narration), 0) / Math.max(1, i.wordsPerSecond);
      items.push(lengthItem(est, i.targetSeconds, true));
      const bad = i.script!.scenes.filter(s => !s.narration.trim() || !s.visual?.prompt?.trim()).length;
      items.push({ id: "complete", label: "Every part has words and a picture idea", status: bad ? "attention" : "ready", required: false, detail: bad ? `${plural(bad, "part")} missing something` : undefined });
    }
    steps.push(mk("script", 1, "Script", "Tell us what the video is about. We write it and check the facts. You can change any line.",
      [{ text: "Check the topic", required: true }, { text: "Read it and change anything you don't like", required: false }], items,
      hasScript ? { label: "Next: choose the voice", kind: "go", target: "voice" } : { label: "Write my script", kind: "run", stage: "script" }));
  }

  // 2. Voice
  {
    const items: CheckItem[] = [];
    items.push({ id: "narrator", label: "Someone to read it", status: i.voice.ok ? "ready" : i.voice.engine === "silent" ? "blocked" : "attention", required: true,
      detail: i.voice.ok ? `Narrator ready (${i.voice.engine})` : i.voice.engine === "silent" ? "No voice is selected, so the video would be silent." : "The voice isn't installed yet.",
      fix: i.voice.ok ? undefined : i.voice.installable ? { label: "Install the free voice", action: "install-voice" } : { label: "Choose a voice in Settings", action: "go", step: "voice" } });
    const p = nodeProgress(i.nodes, ["voice"]);
    items.push({ id: "spoken", label: "Every part is spoken", status: !hasScript ? "todo" : p.total && p.done === p.total ? "ready" : p.done ? "attention" : "todo", required: true,
      detail: !hasScript ? "Write the script first." : p.total && p.done === p.total ? `All ${plural(p.total, "part")} are spoken` : p.done ? `${p.done} of ${p.total} parts are spoken` : "Not spoken yet",
      fix: hasScript && p.done < p.total ? { label: "Make the voices", action: "run", stage: "voice" } : undefined });
    if (i.timingTotal !== null && (!p.total || p.done === p.total)) items.push(lengthItem(i.timingTotal, i.targetSeconds, false));
    steps.push(mk("voice", 2, "Voice", "Choose who reads it and how fast. Listen to a sample of your own words before you decide.",
      [{ text: "Pick a narrator", required: true }, { text: "Set the speed", required: false }], items,
      { label: "Next: choose the look", kind: "go", target: "pictures" }));
  }

  // 3. Pictures
  {
    const items: CheckItem[] = [];
    items.push({ id: "look", label: "A look is chosen", status: i.lookLabel ? "ready" : "todo", required: true, detail: i.lookLabel ? i.lookLabel : "Pick how the video should look." });
    const p = nodeProgress(i.nodes, ["visual"]);
    items.push({ id: "pictures", label: "Every part has a picture", status: !hasScript ? "todo" : p.total && p.done === p.total ? "ready" : p.done ? "attention" : "todo", required: true,
      detail: !hasScript ? "Write the script first." : p.total && p.done === p.total ? `All ${plural(p.total, "picture")} are ready` : p.done ? `${p.done} of ${p.total} pictures are ready` : "No pictures yet",
      fix: hasScript && p.done < p.total ? { label: i.usesCodeDrawing ? "Draw the pictures" : "Make the pictures", action: "run", stage: "visuals" } : undefined });
    if ((i.missingVideoClips ?? 0) > 0) {
      items.push({ id: "videoClips", label: "Video clips added", status: "attention", required: false,
        detail: `${plural(i.missingVideoClips!, "part")} ask for a video clip — follow the guided prompt below and upload one.` });
    }
    if (i.usesCodeDrawing) items.push({ id: "colours", label: "Colours and fonts suit your topic", status: i.hasDirection ? "ready" : "todo", required: false, detail: i.hasDirection ? "Chosen for this video" : "Chosen automatically when the pictures are drawn" });
    if (i.lookScore) items.push({ id: "clear", label: "Drawings are easy to read", status: i.lookScore.passed ? "ready" : "attention", required: false,
      detail: i.lookScore.passed ? undefined : `Quality check scored ${i.lookScore.average}/10. You can still continue.` });
    steps.push(mk("pictures", 3, "Pictures", "Pick how it looks. Try different looks and see them on your own script.",
      [{ text: "Pick a look", required: false }, { text: "Choose a character (optional)", required: false }], items,
      { label: "Next: make the video", kind: "go", target: "video" }));
  }

  // 4. Video
  {
    const items: CheckItem[] = [];
    const p = pv, made = videoMade;
    const changed = p.done > 0 || p.anyStale;   // some of it exists but is out of date
    items.push({ id: "made", label: "The video is made", status: !hasScript ? "todo" : made ? "ready" : changed ? "attention" : "todo", required: true,
      detail: !hasScript ? "Write the script first." : made ? "Up to date" : changed ? "You changed something, so the video needs to be made again." : "Not made yet.",
      fix: hasScript && !made ? { label: changed ? "Make it again" : "Make my video", action: "run", stage: "build" } : undefined });
    if (qaNow) {
      const i2 = { ...i, qa: qaNow };
      const fails = i2.qa!.filter(c => c.level === "fail");
      items.push({ id: "problems", label: "No problems found", status: fails.length ? "blocked" : "ready", required: true, detail: fails.length ? fails.map(c => c.detail ?? c.name).slice(0, 2).join(" ") : undefined,
        fix: fails.length ? { label: "See what to fix", action: "go", step: "publish" } : undefined });
      const len = qaNow.find(c => c.name === "platform-length"); if (len) items.push({ id: "length", label: "Length fits", status: len.level === "pass" ? "ready" : "attention", required: false, detail: len.detail });
      const snd = qaNow.find(c => c.name === "has-audio"); if (snd) items.push({ id: "sound", label: "Sound is present", status: snd.level === "pass" ? "ready" : "blocked", required: false });
    } else items.push({ id: "problems", label: "No problems found", status: "todo", required: true, detail: "Checked after the video is made." });
    steps.push(mk("video", 4, "Video", "Make the video. Watch it, and change anything that isn't right.",
      [{ text: "Press Make my video", required: true }], items,
      { label: "Next: check and publish", kind: "go", target: "publish" }));
  }

  // 5. Publish
  {
    const items: CheckItem[] = [];
    const fails = qaNow?.filter(c => c.level === "fail") ?? [];
    const warns = qaNow?.filter(c => c.level === "warn") ?? [];
    items.push({ id: "checked", label: "Final check passed", status: !qaNow ? "todo" : fails.length ? "blocked" : "ready", required: true,
      detail: !qaNow ? "Checked after the video is made." : fails.length ? `${plural(fails.length, "thing")} to fix before posting` : warns.length ? `Passed, with ${plural(warns.length, "tip")}` : "All clear",
      fix: !qaNow && hasScript ? { label: pv.done > 0 || pv.anyStale ? "Make it again" : "Make my video", action: "run", stage: "build" } : undefined });
    items.push({ id: "kit", label: "Title and description are ready", status: i.hasPublishKit && videoMade ? "ready" : "todo", required: true, detail: i.hasPublishKit ? undefined : "Made together with the final check." });
    if (i.script?.realisticAI) items.push({ id: "disclosure", label: "Say it uses AI pictures", status: "attention", required: false, detail: "Platforms ask you to tick the 'AI-generated' box when you post." });
    steps.push(mk("publish", 5, "Publish", "Take a last look, then copy the title and description.",
      [{ text: "Watch it once", required: true }, { text: "Copy the title and description", required: false }], items,
      { label: "All done", kind: "none" }));
  }

  // Which step needs the person next: the first one whose required items aren't all ready.
  const current = (steps.find(s => !s.ready)?.id ?? "publish") as StepId;
  // A step that isn't ready explains itself: Next runs the first unmet required item's fix.
  for (const s of steps) {
    if (s.ready) continue;
    const unmet = s.items.find(x => x.required && x.status !== "ready") ?? s.items.find(x => x.status === "blocked");
    if (unmet?.fix?.action === "run") s.next = { label: unmet.fix.label, kind: "run", stage: unmet.fix.stage, because: unmet.detail };
    else if (unmet?.fix?.action === "install-voice") s.next = { label: unmet.fix.label, kind: "install-voice", because: unmet.detail };
    else s.next = { label: unmet ? `Next: ${unmet.label.toLowerCase()}` : s.next.label, kind: unmet?.fix?.action === "go" ? "go" : "none", target: unmet?.fix?.action === "go" ? unmet.fix.step : undefined, because: unmet?.detail };
  }
  const est: Estimate | null = hasScript ? (() => {
    // Every screen quotes the same length: the recording's when it is current, otherwise the word count.
    const voice = nodeProgress(i.nodes, ["voice"]);
    const measured = voice.total && voice.done === voice.total ? new Map((i.timingScenes ?? []).map(x => [x.id, x.duration])) : new Map<string, number>();
    const per = i.script!.scenes.map(sc => ({ id: sc.id, seconds: Math.round((measured.get(sc.id) ?? words(sc.narration) / Math.max(1, i.wordsPerSecond)) * 10) / 10 }));
    const all = i.script!.scenes.every(sc => measured.has(sc.id));
    return { perScene: per, total: Math.round((all && i.timingTotal !== null ? i.timingTotal : per.reduce((t, x) => t + x.seconds, 0)) * 10) / 10, target: i.targetSeconds };
  })() : null;
  // The script step's length line agrees with that estimate.
  const scriptStep = steps.find(x => x.id === "script");
  if (est && scriptStep) {
    const at = scriptStep.items.findIndex(x => x.id === "length");
    if (at >= 0) scriptStep.items[at] = lengthItem(est.total, est.target, true);
  }
  return { steps, current, allDone: steps.every(s => s.ready), estimate: est };
}

function mk(id: StepId, number: number, title: string, goal: string, yourTurn: StepView["yourTurn"], items: CheckItem[], next: StepView["next"]): StepView {
  const required = items.filter(x => x.required);
  const ready = required.every(x => x.status === "ready") && !items.some(x => x.status === "blocked");
  const readyCount = items.filter(x => x.status === "ready").length;
  const status = items.some(x => x.status === "blocked" || x.status === "attention") && readyCount > 0 ? "attention"
    : readyCount === items.length ? "done" : readyCount > 0 ? "partial" : "todo";
  return { id, number, title, goal, yourTurn, items, ready, readyCount, total: items.length, status, next };
}

// The voice check shells out to find tools; the app polls while a build runs, so remember the answer briefly.
let ttsMemo: { at: number; v: { ok: boolean } } | null = null;
function ttsCheck(): { ok: boolean } {
  if (ttsMemo && Date.now() - ttsMemo.at < 15_000) return ttsMemo.v;
  const c = runDoctor().checks.find(x => x.id === "tts");
  ttsMemo = { at: Date.now(), v: { ok: !!c?.ok } };
  return ttsMemo.v;
}

/** Gather the facts from a project on disk and build its checklist. */
export function checklistFor(pr: Project, busy = false): Checklist {
  const script = readScript(pr);
  const pl = script ? plan(pr) : null;
  const qaFile = pr.p("qa.json");
  const qaRaw = existsSync(qaFile) ? readJson<any>(qaFile) : null;
  const tj = pr.p("timing.json");
  const timing = existsSync(tj) ? readJson<Timing>(tj) : null;
  const lk = pr.p("look.json");
  const look = existsSync(lk) ? readJson<{ average: number; passed: boolean }>(lk) : null;
  const brief = readJson<any>(pr.p("brief.json"));
  const tts = ttsCheck();
  const engine = pr.config.providers.tts;
  const debt = script ? factDebt(script, loadLedger(pr)) : null;
  const target = (pr.format as any).targetSeconds as [number, number] | undefined;
  return buildChecklist({
    topic: String(brief.topic ?? ""),
    script,
    targetSeconds: pr.style?.targetSeconds ?? target ?? [30, 60],
    wordsPerSecond: paceOf(pr.config, pr.style?.delivery).wordsPerSecond,
    timingTotal: timing?.total ?? null,
    timingScenes: timing?.scenes,
    nodes: (pl?.nodes ?? []).map(n => ({ kind: n.kind, status: n.status })),
    qa: qaRaw ? (qaRaw.checks as any[]).map(c => ({ name: c.name, level: c.level, detail: c.detail })) : null,
    facts: debt ? { total: debt.total, false: debt.false, unverified: debt.unverified, unchecked: debt.unchecked, claims: debt.items.filter(x => x.status !== "none").length } : null,
    voice: { ok: !!tts?.ok && engine !== "silent", engine, installable: engine === "kokoro" },
    review: (() => { const r = script ? loadReview(pr) : null; return r?.fresh ? { total: r.total, passed: r.verdict === "PASS", issues: r.issues.length } : null; })(),
    lookLabel: pr.style?.label ?? null,
    lookScore: look,
    hasDirection: existsSync(pr.p("direction.json")),
    usesCodeDrawing: pr.style?.graphics === "code",
    missingVideoClips: effectiveVisualEngine(pr) === "film" ? 0 : script?.scenes.filter(sc => sc.visual.mediaKind === "video" && !assetFile(pr, sc.id)).length ?? 0,
    hasPublishKit: existsSync(pr.p("out", "publish.json")),
    busy,
  });
}
