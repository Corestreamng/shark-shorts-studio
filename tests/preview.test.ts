import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Infrastructure test, not a quality test: offline stand-in script + placeholder art, in a throw-away workspace.
const home = mkdtempSync(join(tmpdir(), "sss-prev-"));
process.env.SHARK_SHORTS_STUDIO_HOME = home;
process.env.STUDIO_LLM = "mock"; process.env.STUDIO_TTS = "silent"; process.env.STUDIO_IMAGE = "placeholder";
const { createProject } = await import("../src/engine/brief.ts");
const { openProject } = await import("../src/project.ts");
const { scriptStage } = await import("../src/pipeline/script.ts");
const { makePreview, previewKey, cachedPreview } = await import("../src/engine/preview.ts");

const slug = createProject({ format: "howto", topic: "preview mechanism test", style: "bold-poster" });
await scriptStage(openProject(slug), true);
const snapshot = () => readdirSync(join(home, "projects", slug)).sort().join(",") + "|" + (existsSync(join(home, "projects", slug, "manifest.json")) ? readFileSync(join(home, "projects", slug, "manifest.json"), "utf8") : "");

test("a look preview is a real picture, and the project itself is untouched", { timeout: 280_000 }, async () => {
  const before = snapshot();
  const r = await makePreview(slug, { kind: "look" }, () => {});
  assert.equal(r.type, "image"); assert.equal(r.cached, false);
  assert.ok(existsSync(r.file) && statSync(r.file).size > 2000, "a real PNG was written");
  assert.deepEqual([...readFileSync(r.file).subarray(1, 4)], [0x50, 0x4e, 0x47], "it is a PNG");
  assert.equal(snapshot(), before, "no file in the project changed, and its build record is identical");
});

test("asking again for the same thing is instant (cached)", () => {
  const hit = cachedPreview(slug, { kind: "look" });
  assert.ok(hit && hit.cached);
});

test("the cache key follows the choices: another look or another kind is a different preview", () => {
  const a = previewKey(slug, { kind: "look" });
  assert.equal(a, previewKey(slug, { kind: "look" }), "stable");
  assert.notEqual(a, previewKey(slug, { kind: "look", style: "risograph" }));
  assert.notEqual(a, previewKey(slug, { kind: "draft" }));
  assert.equal(cachedPreview(slug, { kind: "look", style: "risograph" }), null);
});
