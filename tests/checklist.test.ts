import { test } from "node:test";
import assert from "node:assert/strict";
import { buildChecklist, type ChecklistInput } from "../src/engine/checklist.ts";

const scene = (id: string, n = 50) => ({ id, narration: Array.from({ length: n }, (_, k) => `word${k}`).join(" "), visual: { prompt: "a picture" } });
const base = (o: Partial<ChecklistInput> = {}): ChecklistInput => ({
  topic: "why the moon drifts away", script: null, targetSeconds: [60, 90], wordsPerSecond: 3, timingTotal: null, nodes: [], qa: null, facts: null,
  voice: { ok: true, engine: "kokoro", installable: true }, lookLabel: "Live diagrams", lookScore: null, hasDirection: false, usesCodeDrawing: true, hasPublishKit: false, ...o,
});
const withScript = (o: Partial<ChecklistInput> = {}) => base({ script: { hook: "The moon is leaving us.", scenes: [scene("s1"), scene("s2"), scene("s3"), scene("s4")], realisticAI: false }, ...o });
const nodes = (status: string) => ["voice", "voice", "mix", "visual", "visual", "compose", "render"].map(kind => ({ kind, status }));
const step = (c: ReturnType<typeof buildChecklist>, id: string) => c.steps.find(s => s.id === id)!;

test("a brand-new project: the first step needs the person, and Next writes the script", () => {
  const c = buildChecklist(base());
  assert.equal(c.current, "script");
  assert.equal(step(c, "script").ready, false);
  assert.deepEqual([step(c, "script").next.kind, step(c, "script").next.stage], ["run", "script"]);
  assert.equal(step(c, "script").next.label, "Write my script");
  assert.equal(c.allDone, false);
});

test("every step explains itself: a goal, 1-3 decisions marked required/optional, and a checklist", () => {
  const c = buildChecklist(withScript());
  assert.equal(c.steps.length, 5);
  for (const s of c.steps) {
    assert.ok(s.goal.length > 20, `${s.id} has a goal`);
    assert.ok(s.yourTurn.length >= 1 && s.yourTurn.length <= 3, `${s.id} lists 1-3 decisions`);
    assert.ok(s.items.length >= 2, `${s.id} has a checklist`);
    assert.equal(s.total, s.items.length);
  }
});

test("a written script makes step 1 ready; Next moves to the voice", () => {
  const s = step(buildChecklist(withScript()), "script");
  assert.equal(s.ready, true);
  assert.deepEqual([s.next.kind, s.next.target], ["go", "voice"]);
});

test("no voice installed: the voice step is not ready and Next offers the install, with the reason", () => {
  const c = buildChecklist(withScript({ voice: { ok: false, engine: "kokoro", installable: true } }));
  const v = step(c, "voice");
  assert.equal(v.ready, false);
  assert.equal(v.next.kind, "install-voice");
  assert.match(v.next.because ?? "", /isn't installed/);
  assert.equal(c.current, "voice");
});

test("a silent setup is blocked, not just a nudge", () => {
  const v = step(buildChecklist(withScript({ voice: { ok: false, engine: "silent", installable: false } })), "voice");
  assert.equal(v.items.find(i => i.id === "narrator")!.status, "blocked");
  assert.equal(v.ready, false);
});

test("partly spoken says how far it got and offers to make the rest", () => {
  const n = [{ kind: "voice", status: "fresh" }, { kind: "voice", status: "missing" }, { kind: "visual", status: "missing" }];
  const v = step(buildChecklist(withScript({ nodes: n })), "voice");
  const spoken = v.items.find(i => i.id === "spoken")!;
  assert.equal(spoken.status, "attention");
  assert.match(spoken.detail!, /1 of 2 parts are spoken/);
  assert.equal(spoken.fix?.action, "run");
});

test("everything done: all steps ready, nothing left to press", () => {
  const c = buildChecklist(withScript({ nodes: nodes("fresh"), timingTotal: 75, hasDirection: true, hasPublishKit: true,
    qa: [{ name: "platform-length", level: "pass" }, { name: "has-audio", level: "pass" }], facts: { total: 0, false: 0, unverified: 0, unchecked: 0, claims: 3 } }));
  assert.equal(c.allDone, true);
  assert.equal(step(c, "publish").next.kind, "none");
  for (const s of c.steps) assert.equal(s.status, "done", s.id);
});

test("changing something after the video is made says so in plain words and offers to make it again", () => {
  const n = nodes("fresh").map(x => x.kind === "compose" ? { ...x, status: "stale" } : x);
  const v = step(buildChecklist(withScript({ nodes: n })), "video");
  const made = v.items.find(i => i.id === "made")!;
  assert.equal(made.status, "attention");
  assert.match(made.detail!, /needs to be made again/);
  assert.equal(made.fix?.label, "Make it again");
});

test("a blocking problem stops the video and publish steps and points at what to fix", () => {
  const c = buildChecklist(withScript({ nodes: nodes("fresh"), qa: [{ name: "has-audio", level: "fail", detail: "No sound in the video." }] }));
  assert.equal(step(c, "video").ready, false);
  assert.equal(step(c, "publish").ready, false);
  assert.match(step(c, "video").items.find(i => i.id === "problems")!.detail!, /No sound/);
});

test("facts: wrong lines block, missing sources nudge, all sourced is ready", () => {
  const f = (o: any) => step(buildChecklist(withScript({ facts: { total: 0, false: 0, unverified: 0, unchecked: 0, claims: 4, ...o } })), "script").items.find(i => i.id === "facts")!;
  assert.equal(f({ false: 1, total: 1 }).status, "blocked");
  assert.equal(f({ unverified: 2, total: 2 }).status, "attention");
  assert.equal(f({ unchecked: 4, total: 4 }).detail, "Not checked yet");
  assert.equal(f({}).status, "ready");
});

test("length is judged against the kind of video, with a friendly range", () => {
  const len = (sec: number) => step(buildChecklist(withScript({ timingTotal: sec })), "voice").items.find(i => i.id === "length")!;
  assert.equal(len(75).status, "ready");
  const short = len(20);
  assert.equal(short.status, "attention");
  assert.match(short.detail!, /1 min to 1 min 30 s|60 s to 90 s|1 min/);
});

test("an opening line that is too long gets a gentle nudge", () => {
  const c = buildChecklist(base({ script: { hook: "This is a very long opening line that goes on and on for far too many words", scenes: [scene("s1")], realisticAI: false } }));
  assert.equal(step(c, "script").items.find(i => i.id === "hook")!.status, "attention");
});

test("AI pictures add a disclosure reminder", () => {
  const c = buildChecklist(withScript({ script: { hook: "Hi", scenes: [scene("s1")], realisticAI: true } }));
  assert.ok(step(c, "publish").items.some(i => i.id === "disclosure"));
});

test("plain-language lint: nothing the person reads contains technical jargon", () => {
  const banned = /\b(render(ing|ed)?|stale|hash|scene lock|tts|llm|manifest|pipeline|stage|ffmpeg|crf|json|api|token|node|cache)\b/i;
  const scenarios = [base(), withScript(), withScript({ voice: { ok: false, engine: "kokoro", installable: true } }), withScript({ voice: { ok: false, engine: "silent", installable: false } }),
    withScript({ nodes: nodes("fresh").map(x => x.kind === "compose" ? { ...x, status: "stale" } : x), lookScore: { average: 5.2, passed: false }, facts: { total: 2, false: 1, unverified: 1, unchecked: 0, claims: 3 } }),
    withScript({ nodes: nodes("fresh"), timingTotal: 20, hasPublishKit: true, qa: [{ name: "x", level: "pass" }], script: { hook: "Hi", scenes: [scene("s1")], realisticAI: true } })];
  for (const sc of scenarios) for (const s of buildChecklist(sc).steps) {
    const text = [s.title, s.goal, s.next.label, s.next.because ?? "", ...s.yourTurn.map(y => y.text), ...s.items.flatMap(i => [i.label, i.detail ?? "", i.fix?.label ?? ""])];
    for (const t of text) assert.doesNotMatch(t, banned, `jargon in step ${s.id}: "${t}"`);
  }
});

test("an out-of-date video is not called 'not made yet', and its old quality results are not shown as good news", () => {
  const n = nodes("fresh").map(x => x.kind === "render" || x.kind === "compose" ? { ...x, status: "stale" } : x);
  const c = buildChecklist(withScript({ nodes: n, hasPublishKit: true, qa: [{ name: "has-audio", level: "pass" }, { name: "platform-length", level: "pass" }] }));
  const made = step(c, "video").items.find(i => i.id === "made")!;
  assert.match(made.detail!, /needs to be made again/);
  assert.equal(step(c, "video").items.find(i => i.id === "problems")!.status, "todo");
  assert.equal(step(c, "publish").items.find(i => i.id === "checked")!.status, "todo");
  assert.equal(step(c, "publish").items.find(i => i.id === "kit")!.status, "todo");
});

test("the storyboard gets a per-part length estimate and the target range", () => {
  const c = buildChecklist(withScript());
  assert.equal(c.estimate!.perScene.length, 4);
  assert.equal(c.estimate!.perScene[0].seconds, 16.7);   // 50 words at 3 words per second
  assert.deepEqual(c.estimate!.target, [60, 90]);
  assert.equal(buildChecklist(base()).estimate, null);
});
