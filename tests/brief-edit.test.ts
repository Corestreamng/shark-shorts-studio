import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const work = mkdtempSync(join(tmpdir(), "shorts-brief-edit-"));
process.env.SHARK_SHORTS_STUDIO_HOME = work;

const { createProject, setBriefDetails, setRenderQuality } = await import("../src/engine/brief.ts");
const { openProject } = await import("../src/project.ts");
const { nodeInputs, plan, record } = await import("../src/engine/graph.ts");
const { readJson } = await import("../src/lib/util.ts");

test("setBriefDetails updates topic, notes, and format without creating a new project", () => {
  const slug = createProject({ format: "explainer", topic: "Initial Topic", notes: "First note" });
  const updated = setBriefDetails(slug, { topic: "Updated Topic", notes: "  Revised note  " });
  assert.equal(updated.topic, "Updated Topic");
  assert.equal(updated.notes, "Revised note");
  const disk = readJson<any>(join(work, "projects", slug, "brief.json"));
  assert.equal(disk.topic, "Updated Topic");
  assert.equal(disk.notes, "Revised note");

  // Empty notes deletes the field cleanly
  const cleared = setBriefDetails(slug, { notes: "   " });
  assert.equal(cleared.notes, undefined);

  // Empty topic throws
  assert.throws(() => setBriefDetails(slug, { topic: "   " }), /cannot be empty/i);
});

test("setRenderQuality invalidates render node only when preset differs from recorded quality", () => {
  const slug = createProject({ format: "explainer", topic: "Quality Graph Check" });
  const pr = openProject(slug);
  mkdirSync(pr.p("video"), { recursive: true });
  mkdirSync(pr.p("out"), { recursive: true });
  writeFileSync(pr.p("script.json"), JSON.stringify({ format: "explainer", title: "T", hook: "H", cta: "C", styleBible: "S", scenes: [{ id: "s1", narration: "Hi", visual: { prompt: "P", motion: "push-in" } }] }));
  writeFileSync(pr.p("video", "index.html"), "<html></html>");
  writeFileSync(pr.p("out", `${slug}.mp4`), "fake");

  // Record render at default Standard ("looks") quality
  assert.equal("quality" in nodeInputs(pr, "render"), false);
  record(pr, "render", nodeInputs(pr, "render"));
  assert.equal(plan(pr).nodes.find(n => n.id === "render")?.status, "stale"); // waiting on upstream compose, no own changed key
  assert.deepEqual(plan(pr).nodes.find(n => n.id === "render")?.changed, []);

  // Switching to "delivery" marks render changed with quality reason
  setRenderQuality(slug, "delivery");
  const renderNode = plan(pr).nodes.find(n => n.id === "render")!;
  assert.deepEqual(renderNode.changed, ["quality"]);
  assert.ok(renderNode.reasons.some(r => /quality/i.test(r)));

  // Switching back to default "looks" clears the diff
  setRenderQuality(slug, "looks");
  assert.deepEqual(plan(pr).nodes.find(n => n.id === "render")?.changed, []);
});

test("cleanup temp work dir", () => {
  rmSync(work, { recursive: true, force: true });
});
