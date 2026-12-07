import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

process.env.STUDIO_TTS = "silent";
process.env.STUDIO_IMAGE = "placeholder";
process.env.STUDIO_LLM = "fake";

const { ROOT } = await import("../src/lib/util.ts");
const { openProject } = await import("../src/project.ts");
const { plan, backtrace, loadManifest, readScript } = await import("../src/engine/graph.ts");
const { commitScript, listHistory, restoreRevision, diffScripts } = await import("../src/engine/history.ts");
const { voiceStage } = await import("../src/pipeline/voice.ts");
const { reviseScript } = await import("../src/engine/revise.ts");
const { registerProvider, completeJson } = await import("../src/providers/llm.ts");
const { validateScript } = await import("../src/pipeline/validate.ts");

const slug = "_test-engine";
const dir = join(ROOT, "projects", slug);
const base = () => ({
  title: "T", format: "howto", hook: "Peel garlic in ten seconds.", cta: "Which step do you skip?",
  scenes: [1, 2, 3, 4].map(i => ({ id: `s${i}`, narration: i === 1 ? "Peel garlic in ten seconds. Watch this." : `Step ${i} does one thing well.`, onScreen: `Step ${i}`, visual: { prompt: `picture ${i}`, motion: i % 2 ? "push-in" : "rise" } })),
});

before(() => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "howto", topic: "garlic" }));
  writeFileSync(join(dir, "script.json"), JSON.stringify(base()));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("a script edit stales exactly the affected voice and everything downstream — nothing else", async () => {
  const pr = openProject(slug);
  await voiceStage(pr);
  let p = plan(pr);
  assert.equal(p.nodes.find(n => n.id === "voice:s2")!.status, "fresh");
  assert.equal(p.nodes.find(n => n.id === "mix")!.status, "fresh");
  const before = loadManifest(pr);

  const s = readScript(pr)!;
  s.scenes[1].narration = "A completely different sentence for scene two.";
  commitScript(pr, s, "edit s2");

  p = plan(pr);
  const status = Object.fromEntries(p.nodes.map(n => [n.id, n.status]));
  assert.equal(status["voice:s2"], "stale");
  for (const id of ["voice:s1", "voice:s3", "voice:s4"]) assert.equal(status[id], "fresh", id);
  assert.equal(status["mix"], "stale");
  const trace = backtrace(p, "mix").map(t => t.node);
  assert.deepEqual(trace, ["voice:s2", "mix"]);
  assert.deepEqual(p.nodes.find(n => n.id === "mix")!.rootCauses, ["voice:s2"]);

  await voiceStage(pr);
  const after = loadManifest(pr);
  assert.equal(after["voice:s1"].at, before["voice:s1"].at, "untouched scene must not be re-voiced");
  assert.notEqual(after["voice:s2"].at, before["voice:s2"].at);
  assert.equal(plan(pr).nodes.find(n => n.id === "mix")!.status, "fresh");
});

test("history: no-op edits make no revision, originals are preserved, restore is itself a revision", () => {
  const pr = openProject(slug);
  const cur = readScript(pr)!;
  assert.equal(commitScript(pr, cur, "noop").rev, null);
  const revs = listHistory(pr);
  assert.equal(revs[0].reason, "original");
  const restored = restoreRevision(pr, 1);
  assert.ok(restored.changes.some(c => c.scene === "s2" && c.field === "narration"));
  assert.match(listHistory(pr).at(-1)!.reason, /restored revision 1/);
});

test("diffScripts is keyed by scene id, not position", () => {
  const a = validateScript(base()), b = validateScript(base());
  b.scenes.reverse();
  assert.ok(diffScripts(a, b).some(c => c.field === "scene order"));
  b.scenes.reverse(); b.scenes[0].visual.prompt = "x";
  assert.deepEqual(diffScripts(a, b).map(c => `${c.scene}.${c.field}`), ["s1.visual.prompt"]);
});

test("LLM chain falls through failures and self-repairs invalid JSON once", async () => {
  let calls = 0;
  registerProvider({ id: "flaky", label: "flaky", available: () => true, async complete({ user }) { calls++; return user.includes("rejected") ? JSON.stringify(base()) : "not json at all"; } });
  registerProvider({ id: "broken", label: "broken", available: () => true, async complete() { throw new Error("401 unauthorized"); } });
  const r = await completeJson("broken,flaky", { system: "s", user: "u" }, validateScript);
  assert.equal(r.provider, "flaky");
  assert.equal(r.repaired, true);
  assert.equal(calls, 2);
  await assert.rejects(() => completeJson("broken", { system: "s", user: "u" }, validateScript), /Every LLM failed/);
});

test("scoped revise cannot touch other scenes or global fields, even if the model does", async () => {
  const pr = openProject(slug);
  const cur = readScript(pr)!;
  registerProvider({ id: "fake", label: "fake", available: () => true, async complete() {
    const s = JSON.parse(JSON.stringify(cur));
    s.scenes[0].narration = "Peel garlic in ten seconds. Changed.";   // out of scope
    s.scenes[2].narration = "Scene three, shortened.";                // in scope
    s.cta = "Changed CTA";                                            // global, not allowed
    return JSON.stringify(s);
  } });
  pr.config.providers.llm = "fake";
  const r = await reviseScript(pr, cur, { instruction: "shorten scene 3", scenes: ["s3"] });
  assert.deepEqual(r.changes.map(c => `${c.scene ?? ""}.${c.field}`), ["s3.narration"]);
  assert.ok(r.reverted.includes("scene s1") && r.reverted.includes("cta"));
  assert.equal(r.proposal.cta, cur.cta);
  assert.equal(readScript(pr)!.scenes[2].narration, cur.scenes[2].narration, "a proposal must not be written to disk");
});
