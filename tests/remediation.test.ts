import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { filterRelevantSnippets } from "../src/lib/web_research.ts";
import {
  checkDocumentaryGates,
  checkMathClaims,
  checkOnScreenCrossRef,
  depthProfileOf,
  runSceneGates,
} from "../src/engine/scene-gates.ts";
import { scriptChecks } from "../src/pipeline/qa.ts";
import { systemPrompt } from "../src/pipeline/prompts.ts";
import { extractStyleGrammar } from "../src/styles/grammar.ts";
import { loadFormat } from "../src/project.ts";
import { loadArtStyle } from "../src/styles.ts";
import { isGlobalOverlayFinding } from "../src/pipeline/look.ts";
import { formatElapsed } from "../src/lib/util.ts";
import { judgeSetting } from "../src/engine/review.ts";
import { isQuota } from "../src/providers/llm.ts";
import type { Script, Timing } from "../src/types.ts";

test("P0: filterRelevantSnippets drops off-topic deep learning hits for PDE queries", () => {
  const hits = [
    { title: "Deep learning", url: "https://en.wikipedia.org/wiki/Deep_learning", snippet: "Neural networks trained with backpropagation on GPUs." },
    { title: "Heat equation", url: "https://en.wikipedia.org/wiki/Heat_equation", snippet: "A partial differential equation (PDE) describing how heat diffuses over time." },
    { title: "Separation of variables", url: "https://en.wikipedia.org/wiki/Separation_of_variables", snippet: "A classic method to solve ODEs and PDEs with boundary conditions." },
  ];
  const filtered = filterRelevantSnippets("How to solve PDEs, baby steps with two real examples", hits);
  assert.equal(filtered.length, 2);
  assert.ok(!filtered.some(h => h.title === "Deep learning"));
});

test("P0: checkMathClaims flags observed PDE #1 and #2 math contradictions", () => {
  const bad: Script = {
    title: "PDE Test",
    format: "explainer",
    hook: "One trick solves heat and strings.",
    cta: "Which next?",
    scenes: [
      { id: "s1", narration: "Split space from time again, divide, and two wave equations appear.", visual: { prompt: "Two boxes" } },
      { id: "s2", narration: "Hold the center up two millimeters, release from rest. Out rings a pure 110-hertz A.", visual: { prompt: "Pick lifts midpoint" } },
      { id: "s3", narration: "Stack harmonics.", onScreen: "Mode 3: 330 Hz (fifth overtone E4)", visual: { prompt: "Symmetric center pluck adding n = 1, n = 2, n = 3" } },
    ],
  };
  const res = checkMathClaims(bad);
  assert.equal(res.level, "fail");
  assert.deepEqual(res.scenes, ["s1", "s2", "s3"]);
});

test("P0: checkOnScreenCrossRef catches unshown n squared exponent cues", () => {
  const bad: Script = {
    title: "PDE Test",
    format: "explainer",
    hook: "Hook.",
    cta: "End?",
    scenes: [
      { id: "s6", narration: "At 633 seconds it cools to fifty.", onScreen: "t = 633 s → 50 °C", visual: { prompt: "Rod cools" } },
      { id: "s7", narration: "See n squared in that exponent? Triple bump vanishes faster.", onScreen: "Decay ∝ n²", visual: { prompt: "Two curves" } },
    ],
  };
  // s7 prints n² directly so it passes
  assert.equal(checkOnScreenCrossRef(bad).level, "pass");

  const missing: Script = {
    ...bad,
    scenes: [
      bad.scenes[0],
      { id: "s7", narration: "See n squared in that exponent? Triple bump vanishes faster.", onScreen: "Faster fade", visual: { prompt: "Two curves" } },
    ],
  };
  assert.equal(checkOnScreenCrossRef(missing).level, "warn");
});

test("P0: compose.ts never bakes raw visual.prompt prose onto placeholder frames", () => {
  const src = readFileSync("src/pipeline/compose.ts", "utf8");
  assert.ok(!src.includes("shortBrief"), "compose.ts must not render raw visual.prompt shortBrief into placeholder HTML");
  assert.ok(src.includes("MISSING PICTURE"), "compose.ts should show a clean non-leaking placeholder label");
});

test("P1: depthProfileOf tiers short / deep-short / deep-lesson cleanly", () => {
  assert.equal(depthProfileOf(20), "short");
  assert.equal(depthProfileOf(60), "short");
  assert.equal(depthProfileOf(90), "short");
  assert.equal(depthProfileOf(175), "deep-short");
  assert.equal(depthProfileOf(240), "deep-short");
  assert.equal(depthProfileOf(469), "deep-lesson");
  assert.equal(depthProfileOf(615), "deep-lesson");
});

test("P1: systemPrompt injects deep-lesson & deep-short guidance without altering short mode", () => {
  const fmt = loadFormat("explainer");
  const st = loadArtStyle("neural-matrix-lattice");
  const shortP = systemPrompt(fmt, { style: st, durationSeconds: 20, topicText: "sharpen a knife" });
  const deepShortP = systemPrompt(fmt, { style: st, durationSeconds: 175, topicText: "Biafra history" });
  const deepLessonP = systemPrompt(fmt, { style: st, durationSeconds: 470, topicText: "Euler identity" });
  assert.ok(!shortP.includes("DEEP-LESSON MODE"));
  assert.ok(!shortP.includes("DEEP-SHORT MODE"));
  assert.ok(deepShortP.includes("DEEP-SHORT MODE"));
  assert.ok(deepLessonP.includes("DEEP-LESSON MODE"));
  assert.ok(deepLessonP.includes("65 words per scene"));
});

test("P1: scriptChecks respects deep-lesson progressive canvas durations and word limits", () => {
  const longNarration = Array(42).fill("step").join(" ");
  const s: Script = {
    title: "Deep Lesson",
    format: "explainer",
    hook: "Three strangers meet.",
    cta: "Which equation next?",
    locks: [{ id: "grid", label: "Grid", phrase: "Unit circle grid" }],
    scenes: [
      { id: "s1", narration: "Three strangers meet. " + longNarration, visual: { prompt: "Grid", motion: "push-in", uses: ["grid"] } },
      { id: "s2", narration: longNarration, visual: { prompt: "Circle", motion: "pan-right", uses: ["grid"] } },
      { id: "s3", narration: longNarration, visual: { prompt: "Spiral", motion: "pull-out", uses: ["grid"] } },
      { id: "s4", narration: longNarration, visual: { prompt: "Phasor", motion: "rise", uses: ["grid"] } },
    ],
  };
  const timing: Timing = {
    total: 420,
    words: [],
    scenes: [
      { id: "s1", start: 0, duration: 28 },
      { id: "s2", start: 28, duration: 30 },
      { id: "s3", start: 58, duration: 25 },
      { id: "s4", start: 83, duration: 25 },
    ],
  };
  const checks = scriptChecks(s, timing, 3, [400, 480]);
  assert.equal(checks.find(c => c.name === "scene-pacing")?.level, "pass");
  assert.equal(checks.find(c => c.name === "visual-change-rate")?.level, "pass");
});

test("P2: checkDocumentaryGates flags overconfident exact-year deep-time claims", () => {
  const bad: Script = {
    title: "Before Clothes",
    format: "stickman-doc",
    hook: "How did humans survive?",
    cta: "Next?",
    scenes: [
      { id: "s1", narration: "In 170,000 years ago an ice age hit.", onScreen: "170,000 YRS AGO", visual: { prompt: "Ice age" } },
      { id: "s2", narration: "Scientists checked lice DNA and found the exact year a bug mutated.", onScreen: "LICE DNA", visual: { prompt: "Lab" } },
      { id: "s3", narration: "Later empires rose across Africa.", onScreen: "Later", visual: { prompt: "Map" } },
    ],
  };
  const gates = checkDocumentaryGates(bad);
  const uh = gates.find(g => g.name === "uncertainty-honesty");
  assert.equal(uh?.level, "warn");
  assert.deepEqual(uh?.scenes, ["s2"]);
});

test("P2: kit.js exposes map, flag, chapterCard, and legendHud helpers", () => {
  const kit = readFileSync("src/pipeline/kit.js", "utf8");
  const gfx = readFileSync("src/pipeline/graphics.ts", "utf8");
  for (const fn of ["map: function", "flag: function", "chapterCard: function", "legendHud: function"]) {
    assert.ok(kit.includes(fn), `kit.js missing ${fn}`);
  }
  for (const helper of ["\"map\"", "\"flag\"", "\"chapterCard\"", "\"legendHud\""]) {
    assert.ok(gfx.includes(helper), `graphics.ts ALLOWED_KIT missing ${helper}`);
  }
  for (const region of ["nigeria", "africa", "eurasia", "europe", "antarctica-ross", "world"]) {
    assert.ok(kit.includes(region), `kit.js map missing region ${region}`);
  }
  for (const c of ["nigeria", "biafra", "norway", "france", "uk", "usa"]) {
    assert.ok(kit.includes(`"${c}"`) || kit.includes(`${c}:`), `kit.js flag missing ${c}`);
  }
});

test("P3: knife-sharpening benchmark stays green under short profile and scene gates", () => {
  const projDir = join("projects", "2026-12-25-three-steps-to-sharpen-a-dull-chef-knife-with-a-");
  if (!existsSync(join(projDir, "script.json"))) return;
  const script = JSON.parse(readFileSync(join(projDir, "script.json"), "utf8")) as Script;
  const timing = JSON.parse(readFileSync(join(projDir, "timing.json"), "utf8")) as Timing;
  const brief = JSON.parse(readFileSync(join(projDir, "brief.json"), "utf8")) as { topic: string; durationSeconds: number; style: string };
  assert.equal(depthProfileOf(brief.durationSeconds), "short");
  const st = loadArtStyle(brief.style);
  const grammar = extractStyleGrammar(st, brief.topic);
  const gates = runSceneGates(script, { mode: "teaching", grammar, range: [18, 22], topic: brief.topic, timing });
  assert.equal(gates.filter(g => g.level === "fail").length, 0, `unexpected gate fails: ${JSON.stringify(gates.filter(g => g.level === "fail"))}`);
  const checks = scriptChecks(script, timing, 3, [18, 22]);
  assert.equal(checks.find(c => c.name === "scene-pacing")?.level, "pass");
  assert.equal(checks.find(c => c.name === "visual-change-rate")?.level, "pass");
  assert.equal(checks.find(c => c.name === "audio-matches-script")?.level, "pass");
});

test("speed/logging: global watermark overlay findings never cap scene graphics", () => {
  assert.equal(isGlobalOverlayFinding(".wm", 'outside_safe_zone: <div> "@mychannel" is outside the safe area'), true);
  assert.equal(isGlobalOverlayFinding(".cap", "outside_safe_zone: caption bar"), true);
  assert.equal(isGlobalOverlayFinding("#s3-g-banner", "outside_safe_zone: banner text"), false);
  assert.equal(isGlobalOverlayFinding("#gfx-s5", "overlap: label hits axis"), false);
  assert.equal(formatElapsed(450), "450ms");
  assert.equal(formatElapsed(4200), "4.2s");
  assert.equal(formatElapsed(72000), "1m12s");
});

test("speed/logging: compose suppresses default @mychannel watermark", () => {
  const src = readFileSync("src/pipeline/compose.ts", "utf8");
  assert.ok(src.includes('handle !== "@mychannel"'));
});

test("llm-pinning: judgeSetting strictly preserves explicit provider settings and order", () => {
  const fakeScript: Script = { title: "T", format: "explainer", hook: "H.", cta: "C?", scenes: [{ id: "s1", narration: "H.", visual: { prompt: "p" } }] };
  const mkPr = (llm: string) => ({
    config: { providers: { llm, tts: "mock", image: "placeholder" } },
    p: () => "/nonexistent/history",
  }) as any;
  assert.equal(judgeSetting(mkPr("agy"), fakeScript), "agy");
  assert.equal(judgeSetting(mkPr("agy,claude-cli"), fakeScript), "agy,claude-cli");
  assert.equal(judgeSetting(mkPr("claude-cli,gemini"), fakeScript), "claude-cli,gemini");
  assert.equal(judgeSetting(mkPr("mock"), fakeScript), "mock");
});

test("quota: isQuota detects agy low credits balance errors to stop batch retries immediately", () => {
  assert.equal(isQuota("ERROR: Your AI credits balance is too low to continue."), true);
  assert.equal(isQuota("Claude usage limit reached"), true);
  assert.equal(isQuota("socket hang up"), false);
});
