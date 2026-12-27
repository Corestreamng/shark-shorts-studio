import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.SHARK_SHORTS_STUDIO_HOME = mkdtempSync(join(tmpdir(), "sss-pictures-"));
process.env.STUDIO_LLM = "mock"; process.env.STUDIO_TTS = "silent"; process.env.STUDIO_IMAGE = "placeholder";
const { createProject } = await import("../src/engine/brief.ts");
const { openProject } = await import("../src/project.ts");
const { runStage } = await import("../src/engine/stages.ts");
const { addNote, notesFor, setNoteDone, deleteNote } = await import("../src/engine/notes.ts");
const { picturePrompts, picturesView, redrawScene, undoPicture, keepPrevious } = await import("../src/engine/pictures.ts");
const { graphicPath } = await import("../src/pipeline/graphics.ts");
const { assetFile, assetMetaPath, readScript } = await import("../src/engine/graph.ts");

const slug = createProject({ format: "howto", topic: "per scene picture work", style: "bold-poster" });
await runStage(openProject(slug), "script");

test("comments are kept per scene and can be ticked off or removed", () => {
  const pr = openProject(slug);
  const n = addNote(pr, "s1", "  make the title bigger ");
  assert.equal(n.text, "make the title bigger");
  setNoteDone(pr, "s1", n.id, true);
  assert.equal(notesFor(pr, "s1")[0].done, true);
  deleteNote(pr, "s1", n.id);
  assert.equal(notesFor(pr, "s1").length, 0);
  assert.throws(() => addNote(pr, "s1", "   "));
});

test("the full prompt carries the whole video, this scene and the open comments", () => {
  const pr = openProject(slug);
  addNote(pr, "s2", "use a warmer background");
  const script = readScript(pr)!;
  const p = picturePrompts(pr, "s2");
  assert.match(p.picture, /FULL VIDEO ARC/);
  assert.ok(p.picture.includes(script.scenes[1].narration));
  assert.match(p.picture, /use a warmer background/);
  assert.match(p.edit!, /use a warmer background/);
  assert.match(p.drawing!, /WHOLE SCRIPT/);
});

test("redrawing one scene applies its comments, leaves the others alone and can be undone", async () => {
  const pr = openProject(slug);
  await redrawScene(pr, "s1");
  const first = readFileSync(graphicPath(pr, "s1"), "utf8");
  addNote(pr, "s1", "add an arrow");
  await redrawScene(pr, "s1", { instruction: "and a circle" });
  const view = picturesView(pr, readScript(pr));
  assert.equal(view.scenes.s1.kind, "drawn");
  assert.equal(view.scenes.s2.kind, "none");
  assert.ok(view.scenes.s1.notes.every(n => n.done));
  assert.ok(view.scenes.s1.canUndo);
  undoPicture(pr, "s1");
  assert.equal(readFileSync(graphicPath(pr, "s1"), "utf8"), first);
});

test("redrawing over an uploaded file keeps it for undo", async () => {
  const pr = openProject(slug);
  mkdirSync(pr.p("assets"), { recursive: true });
  writeFileSync(pr.p("assets", "s3.png"), "mine");
  writeFileSync(assetMetaPath(pr, "s3"), JSON.stringify({ source: "upload" }));
  assert.equal(picturesView(pr, readScript(pr)).scenes.s3.kind, "upload");
  await redrawScene(pr, "s3");
  assert.equal(assetFile(pr, "s3"), null);
  assert.equal(picturesView(pr, readScript(pr)).scenes.s3.kind, "drawn");
  undoPicture(pr, "s3");
  assert.equal(readFileSync(assetFile(pr, "s3")!, "utf8"), "mine");
  assert.equal(picturesView(pr, readScript(pr)).scenes.s3.kind, "upload");
  // Undo of the undo returns to the drawing.
  undoPicture(pr, "s3");
  assert.equal(picturesView(pr, readScript(pr)).scenes.s3.kind, "drawn");
  keepPrevious(pr, "s3");
});

test("the user's wording for the post survives the kit being written again", async () => {
  const { editPublishKit, metaStage } = await import("../src/pipeline/meta.ts");
  const { readJson } = await import("../src/lib/util.ts");
  const pr = openProject(slug);
  mkdirSync(pr.p("out"), { recursive: true });
  metaStage(pr, true);
  const written = readJson<any>(pr.p("out", "publish.json")).title;
  editPublishKit(pr, { title: "  My own title " });
  metaStage(pr, true);
  assert.equal(readJson<any>(pr.p("out", "publish.json")).title, "My own title");
  editPublishKit(pr, { title: "" });
  assert.equal(readJson<any>(pr.p("out", "publish.json")).title, written);
});
