import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { extractHtml, lintExplainerHtml } from "../src/explainer/runtime.ts";
import { injectExplainerData } from "../src/explainer/generate.ts";
import { mockExplainerHtml } from "../src/explainer/mock.ts";
import { listRepoStyles, explainerRepoStatus, requireExplainerRoot } from "../src/explainer/repo.ts";
import { buildExplainerPrompt } from "../src/explainer/prompt.ts";
import { listArtStyles, loadArtStyle } from "../src/styles.ts";

test("extractHtml handles fences, surrounding prose and truncated text", () => {
  const fenced = "Sure:\n```html\n<!DOCTYPE html><html><body>ok</body></html>\n```\nThanks";
  assert.equal(extractHtml(fenced), "<!DOCTYPE html><html><body>ok</body></html>");
  const raw = "preamble <!doctype html><html><body>raw</body></html> trailing";
  assert.equal(extractHtml(raw), "<!doctype html><html><body>raw</body></html>");
});

test("lint discovers the upstream explainer-video style catalog", () => {
  const status = explainerRepoStatus();
  assert.equal(status.ready, true, `explainer-video not ready at ${status.root}; run: npm run explainer:setup`);
  const root = requireExplainerRoot();
  const styles = listRepoStyles(root);
  assert.equal(styles.length, 132);
  assert.equal(listArtStyles().length, 244);
  assert.equal(listArtStyles().filter(s => s.explainerExample).length, 132);
  assert.equal(listArtStyles().filter(s => !s.explainerExample).length, 112);
});

test("lint accepts the upstream three importmap and rejects unresolved bare imports", () => {
  const mock = mockExplainerHtml({
    styleId: "stomp-drum-typography", styleLabel: "Stomp Drum Typography",
    topic: "Why octopuses have three hearts", title: "Three Hearts", duration: 5, fps: 24,
  });
  assert.deepEqual(lintExplainerHtml(mock), []);
  const withThree = mock.replace("</head>", `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>\n</head>`)
    .replace(`import { ExplainerStage }`, `import * as THREE from "three";\n  import { ExplainerStage }`);
  assert.deepEqual(lintExplainerHtml(withThree), []);
  const withoutMap = withThree.replace(/<script type="importmap">[\s\S]*?<\/script>/, "");
  assert.ok(lintExplainerHtml(withoutMap).some(p => p.includes("bare module import")));
  const remoteMap = withThree.replace("/node_modules/three/build/three.module.js", "https://cdn.example.com/three.js");
  assert.ok(lintExplainerHtml(remoteMap).some(p => p.includes("import map entry")));
});

test("lint rejects CSS gradient colors, unrendered 3D worlds and raw canvas text", () => {
  const mock = mockExplainerHtml({
    styleId: "stomp-drum-typography", styleLabel: "Stomp Drum Typography",
    topic: "Why octopuses have three hearts", title: "Three Hearts", duration: 5, fps: 24,
  });
  const cssGradient = mock.replace(/bg:\s*"[^"]*"/, `bg: "linear-gradient(135deg, #fff 0%, #000 100%)"`);
  assert.ok(lintExplainerHtml(cssGradient).some(p => p.includes("CSS gradient strings")));

  const unrenderedWorld = mock.replace("import { ExplainerStage }", `import { createPhysicalWorld } from "/core/runtime/physical-world.js";\n  const world = createPhysicalWorld("noir-maquette");\n  import { ExplainerStage }`);
  assert.ok(lintExplainerHtml(unrenderedWorld).some(p => p.includes("never rendered")));

  const rawText = mock.replace("</script>", `st.ctx.fillText("oops", 10, 10);\n</script>`).replace(/\/\/[^\n]*fillText[^\n]*/g, "");
  assert.ok(lintExplainerHtml(rawText).some(p => p.includes("ctx.fillText")));

  const bareThreeConst = mock.replace("</script>", `const fmt = RGBAFormat;\n</script>`);
  assert.ok(lintExplainerHtml(bareThreeConst).some(p => p.includes("without namespace")));
  assert.ok(!lintExplainerHtml(bareThreeConst.replace("RGBAFormat", "THREE.RGBAFormat")).some(p => p.includes("without namespace")));
});

test("injectExplainerData is idempotent and escapes closing script tags", () => {
  const data = { duration: 5, fps: 24, title: "T</script>", topic: "T", captions: [{ start: 0, end: 1, text: "hi" }] };
  const once = injectExplainerData("<!doctype html><html><head><title>x</title></head><body></body></html>", data);
  assert.equal((once.match(/id="explainer-data"/g) ?? []).length, 1);
  assert.ok(!once.includes("T</script>"));
  const twice = injectExplainerData(once, { ...data, duration: 9 });
  assert.equal((twice.match(/id="explainer-data"/g) ?? []).length, 1);
  assert.match(twice, /"duration":9/);
});

test("prompt carries the locked style grammar, shot fidelity rules and API cheat sheet", () => {
  const style = loadArtStyle("frosted-terminal-cli");
  const { system, user } = buildExplainerPrompt({
    styleSlug: style.explainerExample!, styleLabel: style.label,
    topic: "How noise-cancelling headphones work", title: "Noise Cancelling",
    duration: 5, fps: 24, aspect: "16:9", mode: "short",
  });
  assert.match(system, /TWO NON-NEGOTIABLE RULES \(STYLE LOCK \+ SHOT FIDELITY\)/);
  assert.match(system, /st\.drawText\("Message", x, y/);
  assert.match(system, /importmap/);
  assert.match(system, /BACKGROUND IS YOUR JOB/);
  assert.match(system, /RAW WEBGL LAYERING/);
  assert.match(system, /LAYOUT BANDS/);
  assert.match(system, /THREE COLOR SAFETY/);
  assert.match(system, /NO DUPLICATE IDENTIFIERS/);
  assert.match(system, /world\.renderToStage/);
  assert.match(system, /CLI|Terminal|terminal/i);
  assert.match(user, /How noise-cancelling headphones work/);
  assert.match(user, /exactly 5 seconds/);
});

test("repo bootstrap reports missing engine instead of throwing from catalog helpers", () => {
  const dir = mkdtempSync(join(tmpdir(), "sss-repo-"));
  try {
    const status = explainerRepoStatus(dir);
    assert.equal(status.ready, false);
    assert.equal(status.cloned, false);
    // A fake minimal style dir is enough for repoStyle/listRepoStyles metadata reads.
    mkdirSync(join(dir, "styles", "demo-style"), { recursive: true });
    writeFileSync(join(dir, "styles", "demo-style", "style.json"), JSON.stringify({ station: "04-test", titleEn: "Demo" }));
    writeFileSync(join(dir, "styles", "demo-style", "STYLE.md"), "# Demo");
    mkdirSync(join(dir, "styles", "demo-style", "demo"), { recursive: true });
    writeFileSync(join(dir, "styles", "demo-style", "demo", "index.html"), "<!doctype html>");
    assert.equal(listRepoStyles(dir).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
