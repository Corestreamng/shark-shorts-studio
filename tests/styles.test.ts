import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../src/lib/util.ts";
import { CURATED_MAX_PER_SOURCE, LEGACY_STYLE_ALIASES, listArtStyles, listCategories, listCuratedArtStyles, loadArtStyle, provenanceMarkdown, validateCatalog, type ArtStyle } from "../src/styles.ts";

const clone = (s: ArtStyle, f: (c: NonNullable<ArtStyle["catalog"]>) => void): ArtStyle => { const c = JSON.parse(JSON.stringify(s)) as ArtStyle; f(c.catalog!); return c; };
const base = () => loadArtStyle("relief-halftone-map");

test("every shipped style has a category and a complete licence record", () => {
  assert.deepEqual(validateCatalog(), []);
});

test("catalog styles and legacy aliases resolve cleanly", () => {
  const ids = listArtStyles().map(s => s.id);
  for (const id of [
    "prism-vector-cosmos", "frosted-terminal-cli", "relativistic-well-shader",
    "history-chalk-qa", "relief-halftone-map", "monochrome-noir-essay",
    "stomp-drum-typography", "creator-stack-blueprint", "neural-glitch-hud",
  ]) {
    assert.ok(ids.includes(id), `missing catalog style ${id}`);
  }
  for (const legacyId of Object.keys(LEGACY_STYLE_ALIASES)) {
    const loaded = loadArtStyle(legacyId);
    assert.ok(ids.includes(loaded.id), `legacy alias ${legacyId} did not resolve`);
  }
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
  const onDisk = readFileSync(join(ROOT, "docs", "styles", "PROVENANCE.md"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(onDisk, provenanceMarkdown(), "run: npm run styles:provenance");
});

test("every explainer-video style points at a real upstream explainer-video style, guide, demo and deterministic content hash", async () => {
  const { styleContentHash } = await import("../src/engine/stylepreview.ts");
  const { requireExplainerRoot, repoStyle } = await import("../src/explainer/repo.ts");
  const root = requireExplainerRoot();
  const expStyles = listArtStyles().filter(s => s.explainerExample);
  assert.equal(expStyles.length, 132);
  for (const s of expStyles) {
    assert.ok(s.explainerExample, `${s.id} is missing explainerExample`);
    const ref = repoStyle(root, s.explainerExample!);
    assert.ok(ref, `${s.id} points at unknown upstream style ${s.explainerExample}`);
    assert.equal(existsSync(ref.demoPath), true, `${s.id} missing upstream demo/index.html`);
    assert.equal(existsSync(ref.styleDocPath), true, `${s.id} missing upstream STYLE.md`);
    const html = readFileSync(ref.demoPath, "utf8");
    assert.match(html, /ExplainerStage/, `${s.id} demo/index.html should use ExplainerStage`);
    assert.equal(styleContentHash(s).length, 16);
  }
});

test("upstream style slugs map one-to-one onto distinct studio ids and labels", () => {
  const expStyles = listArtStyles().filter(s => s.explainerExample);
  const all = listArtStyles();
  assert.equal(new Set(expStyles.map(s => s.explainerExample)).size, 132);
  assert.equal(new Set(all.map(s => s.id)).size, 244);
  assert.equal(new Set(all.map(s => s.label.toLowerCase())).size, 244);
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

test("every sample style ships its poster and 5-second clip inside the app", () => {
  const pubspec = readFileSync(join(ROOT, "app", "pubspec.yaml"), "utf8");
  assert.match(pubspec, /assets\/previews\//, "app/pubspec.yaml must pack the preview clips");
  const styles = listArtStyles().filter(s => s.explainerExample);
  assert.equal(styles.length, 132);
  for (const s of styles) {
    assert.equal(existsSync(join(ROOT, "app", "assets", "styles", `${s.id}.webp`)), true, `${s.id} is missing its poster`);
    assert.equal(existsSync(join(ROOT, "app", "assets", "previews", `${s.id}.mp4`)), true, `${s.id} is missing its 5-second clip`);
  }
});

test("the unified catalog has all 244 styles with unique ids, unique names and clean-room specs", () => {
  const styles = listArtStyles();
  assert.equal(styles.length, 244, `expected 244 styles, got ${styles.length}`);
  assert.equal(new Set(styles.map(s => s.id)).size, 244, "duplicate style ids found");
  assert.equal(new Set(styles.map(s => s.label.trim().toLowerCase())).size, 244, "duplicate style labels found");
  for (const s of styles) {
    if (s.explainerExample) {
      assert.ok(Array.isArray(s.personalities) && s.personalities.length >= 2, `${s.id} must define >= 2 personalities`);
      const presetNames = new Set(s.personalities.map(p => p.label.toLowerCase()));
      assert.equal(presetNames.size, s.personalities.length, `${s.id} has duplicate personality labels`);
    }
    if (s.catalog?.source?.method === "clean-room") {
      const spec = join(ROOT, "docs", "styles", "specs", `${s.id}.md`);
      assert.equal(existsSync(spec), true, `missing clean-room spec docs/styles/specs/${s.id}.md`);
    }
  }
});

test("the curated catalog caps every source at 20, keeps all homepage clips and default styles, and mixes engines", () => {
  const curated = listCuratedArtStyles();
  const ids = new Set(curated.map(s => s.id));
  const bySource = new Map<string, number>();
  let film = 0, sharkFrames = 0, pictures = 0;
  for (const s of curated) {
    const src = (s.catalog?.source?.inspiredBy || "original").split(" (")[0];
    bySource.set(src, (bySource.get(src) ?? 0) + 1);
    if (s.explainerExample) film++;
    else if (s.catalog?.engine === "code") sharkFrames++;
    else pictures++;
  }
  for (const [src, count] of bySource) {
    assert.ok(count <= CURATED_MAX_PER_SOURCE, `source "${src}" has ${count} curated styles (max ${CURATED_MAX_PER_SOURCE})`);
  }
  assert.ok(film >= 12 && sharkFrames >= 20 && pictures >= 4, `expected mixed engines, got film=${film}, sharkFrames=${sharkFrames}, pictures=${pictures}`);
  for (const id of [
    "storybook-paper-cutout", "subsea-cable-exploded", "vivid-flat-infographic", "deep-cosmos-voyager",
    "lost-harbor-cartography", "compound-ledger-curve", "islet-micro-anatomy", "painted-fable-stage",
    "colonnade-stone-walk", "bioluminescent-atp-cell", "retaining-wall-moments", "wave-search-visualizer",
    "noir-vault-diorama", "prism-vector-cosmos", "history-chalk-qa",
  ]) {
    assert.equal(ids.has(id), true, `required style "${id}" missing from curated catalog`);
  }
});
