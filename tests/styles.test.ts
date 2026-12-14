import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
