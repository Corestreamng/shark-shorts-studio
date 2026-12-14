import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../src/lib/util.ts";
import { listArtStyles, listCategories, loadArtStyle, provenanceMarkdown, validateCatalog, type ArtStyle } from "../src/styles.ts";

const clone = (s: ArtStyle, f: (c: NonNullable<ArtStyle["catalog"]>) => void): ArtStyle => { const c = JSON.parse(JSON.stringify(s)) as ArtStyle; f(c.catalog!); return c; };
const base = () => loadArtStyle("risograph");

test("every shipped style has a category and a complete licence record", () => {
  assert.deepEqual(validateCatalog(), []);
});

test("existing style ids are unchanged, so existing projects keep working", () => {
  const ids = listArtStyles().map(s => s.id);
  for (const id of ["bold-poster", "cinematic-drama", "clean-tech", "night-lab", "painterly", "paper-stickman", "photo-real", "picture-book", "risograph"]) assert.ok(ids.includes(id), id);
});

test("categories are unique and every style's category exists", () => {
  const cats = listCategories();
  assert.equal(new Set(cats.map(c => c.id)).size, cats.length);
  for (const s of listArtStyles()) assert.ok(cats.some(c => c.id === s.catalog!.category), s.id);
});

test("a style with no licence record, an empty licence or an unknown category is rejected", () => {
  const noMeta = { ...base(), catalog: undefined } as ArtStyle;
  assert.match(validateCatalog([noMeta]).join(), /no catalog block/);
  assert.match(validateCatalog([clone(base(), c => { c.source.licence = " "; })]).join(), /licence is empty/);
  assert.match(validateCatalog([clone(base(), c => { c.category = "nope"; })]).join(), /unknown category/);
});

test("the licence rules: adopted code must be MIT with an attribution; non-commercial or personal-use sources are clean-room only", () => {
  const adopt = (licence: string, attribution = "") => clone(base(), c => { c.source = { origin: "inspired-by", inspiredBy: "someone/project", method: "adopted-MIT", licence, attribution }; });
  assert.deepEqual(validateCatalog([adopt("MIT", "Name, MIT")]), []);
  assert.match(validateCatalog([adopt("MIT")]).join(), /needs an attribution/);
  assert.match(validateCatalog([adopt("CC BY-NC 4.0", "x")]).join(), /only MIT/);
  const clean = (licence: string) => clone(base(), c => { c.source = { origin: "inspired-by", inspiredBy: "tinycharts", method: "clean-room", licence }; });
  assert.deepEqual(validateCatalog([clean("personal use only (all rights reserved)")]).filter(p => /non-commercial or personal/.test(p)), [], "clean-room from a restricted source is fine");
  const copied = clone(base(), c => { c.source = { origin: "inspired-by", inspiredBy: "tinycharts", method: "original", licence: "personal use only" }; });
  assert.match(validateCatalog([copied]).join(), /only be used clean-room/);
  assert.match(validateCatalog([clone(base(), c => { c.source = { origin: "inspired-by", method: "clean-room", licence: "MIT" }; })]).join(), /needs the project it came from/);
});

test("the generated licence ledger in docs is up to date", () => {
  const onDisk = readFileSync(join(ROOT, "docs", "styles", "PROVENANCE.md"), "utf8");
  assert.equal(onDisk, provenanceMarkdown(), "run: npm run styles:provenance");
});

test("every code-drawn style has a valid, lint-safe sample scene for previews", async () => {
  const { hasSample, samplePath, styleContentHash } = await import("../src/engine/stylepreview.ts");
  const { lintGraphic } = await import("../src/pipeline/graphics.ts");
  const codeStyles = listArtStyles().filter(s => s.graphics === "code");
  assert.ok(codeStyles.length >= 6);
  for (const s of codeStyles) {
    assert.equal(hasSample(s.id), true, `${s.id} is missing styles/samples/${s.id}/graphic.{html,js}`);
    const html = readFileSync(samplePath(s.id, "graphic.html"), "utf8");
    const js = readFileSync(samplePath(s.id, "graphic.js"), "utf8");
    assert.deepEqual(lintGraphic({ html, js }, 15), [], `${s.id} sample failed lintGraphic`);
    assert.equal(styleContentHash(s).length, 16);
  }
});

test("styleOptions parse, validate, apply contrast repair and 16:9 dimensions", async () => {
  const { parseStyleSetFlags, cleanStyleOptions } = await import("../src/styles.ts");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const home = mkdtempSync(join(tmpdir(), "sss-opt-"));
  process.env.SHARK_SHORTS_STUDIO_HOME = home;
  process.env.STUDIO_TTS = "silent";
  const { createProject, setStyles } = await import("../src/engine/brief.ts");
  const { openProject } = await import("../src/project.ts");
  const { commitScript } = await import("../src/engine/history.ts");
  const { styleDirection } = await import("../src/pipeline/direction.ts");
  const { voiceStage } = await import("../src/pipeline/voice.ts");
  const { composeStage } = await import("../src/pipeline/compose.ts");

  const parsed = parseStyleSetFlags(["mode=light", "accent=#ff5a36", "aspect=16:9", "motionIntensity=energetic", "density=rich", "font=Oswald"]);
  assert.equal(parsed.aspect, "16:9");
  assert.equal(parsed.mode, "light");
  assert.throws(() => parseStyleSetFlags(["unknown=1"]), /Unknown style option/);
  assert.throws(() => parseStyleSetFlags(["aspect=4:3"]), /Invalid value/);
  assert.deepEqual(cleanStyleOptions({ accent: "not-hex", mode: "dark" }), { mode: "dark" });

  const slug = createProject({ format: "explainer", topic: "Wide custom test", style: "blueprint", styleOptions: parsed });
  let pr = openProject(slug);
  assert.equal(pr.config.video.width, 1920);
  assert.equal(pr.config.video.height, 1080);
  const dir = styleDirection(pr);
  assert.equal(dir.mode, "light");
  assert.equal(dir.fonts.value, "Oswald");

  commitScript(pr, {
    title: "Wide test", format: "explainer", hook: "Wide frame.", cta: "Done.",
    scenes: [
      { id: "s1", narration: "First scene.", visual: { prompt: "One", motion: "static" } },
      { id: "s2", narration: "Second scene.", visual: { prompt: "Two", motion: "static" } },
      { id: "s3", narration: "Third scene.", visual: { prompt: "Three", motion: "static" } },
    ],
  }, "wide");
  await voiceStage(pr);
  composeStage(pr, true);
  assert.match(readFileSync(pr.p("video", "index.html"), "utf8"), /data-width="1920" data-height="1080"/);

  setStyles(slug, { styleOptions: null });
  pr = openProject(slug);
  assert.equal(pr.config.video.width, 1080);
});

test("the curated catalog has 100 unique styles and every clean-room style has a spec", () => {
  const styles = listArtStyles();
  assert.equal(styles.length, 100, `expected 100 curated styles, got ${styles.length}`);
  assert.equal(new Set(styles.map(s => s.id)).size, 100);
  for (const s of styles) {
    if (s.catalog?.source?.method === "clean-room") {
      const spec = join(ROOT, "docs", "styles", "specs", `${s.id}.md`);
      assert.equal(existsSync(spec), true, `missing clean-room spec docs/styles/specs/${s.id}.md`);
    }
  }
});
