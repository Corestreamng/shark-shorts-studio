import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "sss-playbook-"));
process.env.SHARK_SHORTS_STUDIO_HOME = home;
process.env.STUDIO_LLM = "mock";
process.env.STUDIO_TTS = "silent";
process.env.STUDIO_IMAGE = "placeholder";

const { ROOT, run } = await import("../src/lib/util.ts");
const { createProject } = await import("../src/engine/brief.ts");
const { openProject } = await import("../src/project.ts");
const { commitScript } = await import("../src/engine/history.ts");
const { parseMarkdownGuides, scanAssetsFolder, importProjectAssets, loadVideoGuides, makeAnimatedGif } = await import("../src/engine/assets.ts");
const { assetFile, assetSource, plan } = await import("../src/engine/graph.ts");
const { checklistFor } = await import("../src/engine/checklist.ts");
const { visualsStage } = await import("../src/pipeline/visuals.ts");
const { voiceStage } = await import("../src/pipeline/voice.ts");
const { composeStage } = await import("../src/pipeline/compose.ts");
const { generateImage } = await import("../src/providers/image.ts");

const LOCAL_PLAYBOOK_DIR = join(ROOT, "presenters", "playbook");

function buildPlaybookFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "sss-playbook-assets-"));
  const docsDir = join(dir, "playbook");
  mkdirSync(docsDir, { recursive: true });
  const tinyJpg = join(dir, "_tiny.jpg");
  run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=navy:s=64x64:d=0.1", "-frames:v", "1", tinyJpg]);
  const jpgBytes = readFileSync(tinyJpg);
  for (const name of ["intake-credit.jpg", "pay-supplier-credit.jpg", "tally-card-after-intake.jpg"]) {
    writeFileSync(join(dir, name), jpgBytes);
  }
  writeFileSync(join(docsDir, "01-intake.md"), [
    "# Store intake & supplier settlement",
    "",
    "![Add Stock Batch on credit screen (1310)](../intake-credit.jpg)",
    "*Figure 1: Record gloves received on credit (1310).* ",
    "",
    "![Pay supplier for a credit batch modal](../pay-supplier-credit.jpg)",
    "*Figure 2: Pay the supplier credit batch from aged payables.*",
    "",
    "![Tally card after intake](../tally-card-after-intake.jpg)",
    "*Figure 3: Tally card records every stock movement.*",
  ].join("\n"));
  return dir;
}

const FIXTURE_DIR = buildPlaybookFixture();

test("markdown guides and screenshots resolve completely", () => {
  const guides = parseMarkdownGuides(join(FIXTURE_DIR, "playbook"), FIXTURE_DIR);
  assert.equal(guides.length, 1);
  assert.equal(guides[0].figures.length, 3);
  const scan = scanAssetsFolder(FIXTURE_DIR);
  assert.ok(scan.files.some(f => f.name === "intake-credit.jpg" && f.caption?.includes("1310")));

  if (existsSync(join(LOCAL_PLAYBOOK_DIR, "playbook"))) {
    const localGuides = parseMarkdownGuides(join(LOCAL_PLAYBOOK_DIR, "playbook"), LOCAL_PLAYBOOK_DIR);
    assert.equal(localGuides.length, 7, "all 7 local playbook markdown guides are parsed");
    const allFigs = localGuides.flatMap(g => g.figures);
    assert.ok(allFigs.length >= 40, `expected >= 40 screenshot links, got ${allFigs.length}`);
    const unresolved = allFigs.filter(f => !f.resolvedPath || !existsSync(f.resolvedPath));
    assert.deepEqual(unresolved, [], "every local playbook screenshot link resolves on disk");
  }
});

test("folder scan matches playbook screenshots to script scenes and pins them into a Needs-pictures project", async () => {
  const slug = createProject({ format: "howto", topic: "Hospital store intake and supplier payment", style: "clean-tech", assetsDir: FIXTURE_DIR });
  const pr = openProject(slug);
  commitScript(pr, {
    title: "Store stock intake",
    format: "howto",
    hook: "Track every batch from intake to payment.",
    cta: "Check the tally card.",
    scenes: [
      { id: "s1", narration: "Record gloves received on credit in the stock batch modal.", visual: { prompt: "Add Stock Batch on credit screen", motion: "push-in" } },
      { id: "s2", narration: "Pay the supplier credit batch from the aged payables report.", visual: { prompt: "Pay supplier for a credit batch modal", motion: "pan-left" } },
      { id: "s3", narration: "Show the pharmacist dispensing paracetamol at the counter.", visual: { prompt: "Pharmacist handing medicine across the counter", motion: "push-in", mediaKind: "video" } },
    ],
  }, "playbook test");

  const scan = scanAssetsFolder(FIXTURE_DIR, undefined, readScriptSafe(pr));
  assert.ok(scan.matches.some(m => m.sceneId === "s1" && m.name === "intake-credit.jpg"), `s1 matched: ${JSON.stringify(scan.matches)}`);
  assert.ok(scan.matches.some(m => m.sceneId === "s2" && (m.name.includes("pay-supplier") || m.name.includes("aged-payables"))), `s2 matched: ${JSON.stringify(scan.matches)}`);

  await visualsStage(pr);
  assert.equal(assetSource(pr, "s1"), "folder");
  assert.equal(assetSource(pr, "s2"), "folder");
  assert.equal(assetFile(pr, "s3"), null, "video scene without clip is not fake-generated");

  const guides = loadVideoGuides(pr, readScriptSafe(pr));
  assert.ok(guides.s3?.prompt.includes("Pharmacist handing medicine"));
  assert.equal(guides.s3?.aspect, "9:16");

  const chk = checklistFor(pr);
  const picStep = chk.steps.find(s => s.id === "pictures")!;
  assert.ok(picStep.items.some(i => i.id === "videoClips" && i.status === "attention"), "checklist nudges user about guided video clip");

  await voiceStage(pr);
  composeStage(pr, true);
  const html = readFileSync(pr.p("video", "index.html"), "utf8");
  assert.match(html, /assets\/s1\.jpg/);
  assert.match(html, /assets\/s2\.jpg/);
});

test("code-drawn styles accept user-supplied screenshots/GIFs on chosen scenes while drawing the rest in code", async () => {
  const slug = createProject({ format: "explainer", topic: "Playbook tally card ledger", style: "blueprint", assetsDir: FIXTURE_DIR });
  const pr = openProject(slug);
  commitScript(pr, {
    title: "Tally card ledger",
    format: "explainer",
    hook: "Every receipt updates the tally card.",
    cta: "Trace every unit.",
    scenes: [
      { id: "s1", narration: "The tally card records every stock movement.", visual: { prompt: "Tally card screen", motion: "static" } },
      { id: "s2", narration: "The balance updates automatically.", visual: { prompt: "Flow diagram of balance update", motion: "static" } },
      { id: "s3", narration: "Every batch reconciles at closing.", visual: { prompt: "Closing ledger equation", motion: "static" } },
    ],
  }, "mixed code+asset test");

  // Assign a real screenshot to s1 ONLY; leave s2 and s3 as code graphics.
  importProjectAssets(pr, [{ sceneId: "s1", file: join(FIXTURE_DIR, "tally-card-after-intake.jpg") }]);
  for (const sid of ["s2", "s3"]) {
    writeFileSync(pr.p("assets", `${sid}.graphic.json`), JSON.stringify({
      html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920"><rect id="g-r" x="240" y="760" width="600" height="220" style="fill:var(--accent)"/></svg>`,
      js: `tl.fromTo('#g-r',{opacity:0},{opacity:1,duration:.5},at(0));`,
      at: "2026-01-01T00:00:00.000Z", provider: "test",
    }));
  }
  // Make s2 graphic node fresh in manifest so visualsStage skips AI call.
  await voiceStage(pr);
  const pl = plan(pr);
  assert.equal(pl.nodes.find(n => n.id === "visual:s1")?.status, "pinned");
  composeStage(pr, true);
  const html = readFileSync(pr.p("video", "index.html"), "utf8");
  assert.match(html, /assets\/s1\.jpg/, "s1 uses the user-supplied screenshot");
  assert.match(html, /g-stage/, "s2 renders its code-drawn SVG");
});

test("GIF assets are accepted and animated GIFs can be created without video-gen models", async () => {
  await assert.rejects(() => generateImage("runway-video", "anything", join(home, "x")), /Video-generation models are not used/);

  const gifOut = join(home, "sample.gif");
  // Generate a 2-frame tiny PNG -> GIF via ffmpeg to prove GIF conversion works offline.
  const { run } = await import("../src/lib/util.ts");
  const mp4 = join(home, "tiny.mp4");
  run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=120x120:d=0.4", mp4]);
  makeAnimatedGif(mp4, gifOut, { fps: 8, width: 120 });
  assert.ok(existsSync(gifOut));
  assert.equal(readFileSync(gifOut).subarray(0, 3).toString("ascii"), "GIF");

  const slug = createProject({ format: "howto", topic: "GIF test", style: "clean-tech" });
  const pr = openProject(slug);
  commitScript(pr, {
    title: "GIF test", format: "howto", hook: "Watch the loop.", cta: "Done.",
    scenes: [
      { id: "s1", narration: "A crisp animated GIF demo.", visual: { prompt: "GIF screen", motion: "static" } },
      { id: "s2", narration: "Second scene continues smoothly.", visual: { prompt: "Follow-up screen", motion: "push-in" } },
      { id: "s3", narration: "Wrap up clearly.", visual: { prompt: "Summary screen", motion: "rise" } },
    ],
  }, "gif");
  importProjectAssets(pr, [{ sceneId: "s1", file: gifOut }]);
  assert.ok(assetFile(pr, "s1")?.endsWith(".gif"));
  await voiceStage(pr);
  composeStage(pr, true);
  assert.match(readFileSync(pr.p("video", "index.html"), "utf8"), /assets\/s1\.gif/);
});

function readScriptSafe(pr: ReturnType<typeof openProject>) {
  return JSON.parse(readFileSync(pr.p("script.json"), "utf8"));
}
