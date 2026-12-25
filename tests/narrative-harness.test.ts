import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { extractStyleGrammar, styleGrammarBrief, styleLockSheet } from "../src/styles/grammar.ts";
import { detectNarrativeMode, detectRequestedCount, mockBlueprint, validateBlueprint } from "../src/pipeline/blueprint.ts";
import { checkBadSpeech, checkDemoNounLeak, checkDurationBudget, checkSceneGrounding, checkVisualDiversity, runSceneGates } from "../src/engine/scene-gates.ts";
import { buildExplainerPrompt } from "../src/explainer/prompt.ts";
import { lintGraphic } from "../src/pipeline/graphics.ts";
import { DIMENSIONS, parseReview } from "../src/engine/review.ts";
import { listArtStyles, loadArtStyle } from "../src/styles.ts";
import { FORMAT_IDS, type Script } from "../src/types.ts";
import { generateImage, videoProviderStatus } from "../src/providers/image.ts";
import { buildSceneImagePromptPacket, buildCastSheetPrompt } from "../src/engine/assets.ts";
import { listProviders } from "../src/providers/llm.ts";
import { validateScript } from "../src/pipeline/validate.ts";
import { buildImagePrompt } from "../src/pipeline/prompts.ts";
import { directionCss } from "../src/pipeline/direction.ts";

const HEX6 = /^#[0-9a-f]{6}$/i;

test("extractStyleGrammar works across all available styles and respects topic overlap", () => {
  const styles = listArtStyles();
  assert.ok(styles.length >= 100, `expected full style catalog, got ${styles.length}`);
  for (const s of styles) {
    const gr = extractStyleGrammar(s, "How copper rods conduct heat");
    assert.equal(gr.styleId, s.id);
    for (const k of ["ground", "ink", "accent", "accent2", "dim", "grid"] as const) {
      assert.match(gr.palette[k], HEX6, `${s.id} palette.${k}=${gr.palette[k]}`);
    }
    assert.ok(gr.typography.headingFont.length > 0);
    assert.ok(gr.transitionGrammar.length > 0);
    const sheet = styleLockSheet(gr);
    assert.ok(sheet.includes(gr.palette.ground));
  }

  // Topic-overlap safety: if topic IS about transformers/tokens, those nouns are allowed!
  const nml = loadArtStyle("neural-matrix-lattice");
  const pdeGrammar = extractStyleGrammar(nml, "How to solve partial differential equations, two real examples");
  assert.ok(pdeGrammar.bannedDemoNouns.some(n => /transformer|matrix panels|vertical spines|attention/.test(n)), "PDE should ban transformer/matrix demo nouns");

  const tfGrammar = extractStyleGrammar(nml, "How transformer attention heads and weight matrices work");
  assert.ok(!tfGrammar.bannedDemoNouns.includes("transformer"), "transformer topic must allow 'transformer'");
  assert.ok(!tfGrammar.bannedDemoNouns.includes("attention head"), "transformer topic must allow 'attention head'");

  const tb = loadArtStyle("anatomy-token-bucket");
  const photoGrammar = extractStyleGrammar(tb, "How photosynthesis turns sunlight into sugar");
  assert.ok(photoGrammar.bannedDemoNouns.some(n => /token|bucket|overflow valve/.test(n)), "photosynthesis should ban token-bucket nouns");
});

test("detectNarrativeMode and detectRequestedCount route all genres cleanly", () => {
  assert.equal(detectNarrativeMode("howto", "How to solve PDEs"), "teaching");
  assert.equal(detectNarrativeMode("explainer", "How to solve PDEs, baby steps with two real examples"), "teaching");
  assert.equal(detectNarrativeMode("explainer", "History of the Silk Road trade routes"), "documentary");
  assert.equal(detectNarrativeMode("stickman-doc", "Why did humans adopt dogs"), "documentary");
  assert.equal(detectNarrativeMode("animated-story", "The lantern keeper"), "story");
  assert.equal(detectNarrativeMode("drama", "The deed in the drawer"), "story");
  assert.equal(detectNarrativeMode("mythic", "Bridge of silence"), "story");
  assert.equal(detectNarrativeMode("explainer", "How to solve PDEs", "", "story"), "story");

  assert.deepEqual(detectRequestedCount("How to solve PDEs, baby steps with two real examples"), { kind: "examples", count: 2 });
  assert.deepEqual(detectRequestedCount("3 worked cases for recursion"), { kind: "examples", count: 3 });
  assert.deepEqual(detectRequestedCount("Four simple steps to bake sourdough"), { kind: "steps", count: 4 });
});

test("validateBlueprint rejects weak-LLM omissions and accepts grounded plans", () => {
  const req = { kind: "examples" as const, count: 2 };
  // Missing workedSteps & scopeOrRules & only 1 example
  assert.throws(() => validateBlueprint({
    mode: "teaching",
    premise: "Solve PDEs",
    periodOrWorld: "Calculus",
    entities: [],
    beats: [
      { number: 1, role: "hook", beatGoal: "hook", causeLink: "open", narrationCue: "hi", frame: { setting: "desk", subjects: ["equation"], action: "appears", before: "blank", after: "shown", groundingDetails: ["u(x,t)"] } },
      { number: 2, role: "example", beatGoal: "ex1", causeLink: "therefore", narrationCue: "heat", frame: { setting: "rod", subjects: ["metal rod"], action: "heats", before: "blue", after: "red", groundingDetails: ["u_t=a u_xx"] } },
      { number: 3, role: "step", beatGoal: "s", causeLink: "therefore", narrationCue: "x", frame: { setting: "board", subjects: ["terms"], action: "split", before: "joined", after: "split", groundingDetails: ["X(x)"] } },
      { number: 4, role: "payoff", beatGoal: "end", causeLink: "therefore", narrationCue: "done", frame: { setting: "desk", subjects: ["summary"], action: "locks", before: "open", after: "checked", groundingDetails: ["4 steps"] } },
    ],
    endingPayoff: "done",
  }, "teaching", req), /at least 2 beats|workedSteps|scopeOrRules/i);

  // Story without recurring entity locks fails
  assert.throws(() => validateBlueprint({
    mode: "story",
    premise: "A chase",
    periodOrWorld: "Night city",
    entities: [],
    beats: Array.from({ length: 4 }, (_, i) => ({
      number: i + 1, role: "beat", beatGoal: "g", causeLink: "BUT", narrationCue: "c",
      frame: { setting: `street ${i}`, subjects: ["courier"], action: "runs", before: "still", after: "sprinting", groundingDetails: [`lamp ${i}`] },
    })),
    endingPayoff: "escapes",
  }, "story"), /entities/i);

  // Valid mock blueprint passes for every mode
  for (const mode of ["teaching", "documentary", "story"] as const) {
    const bp = mockBlueprint("Test topic", mode, mode === "teaching" ? req : undefined, 5);
    assert.equal(validateBlueprint(bp, mode, mode === "teaching" ? req : undefined).mode, mode);
  }
});

test("scene gates catch PDE anti-patterns (demo leak, bad speech, missing examples) and pass clean scripts", () => {
  const nml = loadArtStyle("neural-matrix-lattice");
  const pdeGrammar = extractStyleGrammar(nml, "How to solve PDEs, baby steps with two real examples");

  const badPde: Script = {
    title: "Bad PDE",
    format: "explainer",
    hook: "Partial differential equations sound scary? Relax!",
    cta: "One equation predicts them all.",
    scenes: [
      { id: "s1", narration: "Partial differential equations sound scary? Relax! Here is u sub x x.", visual: { prompt: "Five receding silver vertical spines and nine ruled matrix panels with column vectors" } },
      { id: "s2", narration: "It is a magic trick that simply solves heat.", visual: { prompt: "Five receding silver vertical spines and nine ruled matrix panels with column vectors" } },
      { id: "s3", narration: "One equation predicts them all in a wave.", visual: { prompt: "Five receding silver vertical spines and nine ruled matrix panels with column vectors" } },
      { id: "s4", narration: "That finishes it.", visual: { prompt: "Abstract glowing background" } },
    ],
  };
  assert.equal(checkDemoNounLeak(badPde, pdeGrammar).level, "fail");
  assert.equal(checkSceneGrounding(badPde).level, "fail");
  assert.equal(checkVisualDiversity(badPde).level, "fail");
  assert.equal(checkBadSpeech(badPde).level, "warn");
  const all = runSceneGates(badPde, { mode: "teaching", grammar: pdeGrammar, range: [81, 99], topic: "How to solve PDEs, two real examples" });
  assert.equal(all.find(g => g.name === "example-coverage")?.level, "fail");
  assert.equal(all.find(g => g.name === "worked-steps")?.level, "fail");

  const dur = checkDurationBudget(badPde, [81, 99], 2.65);
  assert.equal(dur.level, "warn");

  // Clean teaching script passes
  const goodPde: Script = {
    title: "Solve PDEs Step by Step",
    format: "explainer",
    hook: "Two equations, one shared separation method.",
    cta: "Which boundary condition breaks this trick first?",
    locks: [{ id: "rod", label: "Copper Rod", phrase: "1D brushed copper rod with blue cold ends and glowing orange core" }],
    scenes: [
      { id: "s1", onScreen: "u(x,t)", narration: "Temperature changes across both distance and time along a rod.", visual: { prompt: "Wide shot of a 1D copper rod with glowing left end and cool blue right end", uses: ["rod"] } },
      { id: "s2", onScreen: "1. Variables -> 2. Method -> 3. Boundaries", narration: "Step one: list variables. Step two: pick a method. Step three: apply fixed ends.", visual: { prompt: "Split diagram board showing axes, equation box, and clamped rod boundary checklist" } },
      { id: "s3", onScreen: "Example 1: u = X·T -> T'/aT = X''/X", narration: "Example one: split the heat equation into space and time, setting both equal to a negative constant.", visual: { prompt: "Close-up of copper rod thermal profile splitting into spatial sine panel and decaying time curve", uses: ["rod"] } },
      { id: "s4", onScreen: "Example 2: Guitar String Nodes", narration: "Example two: pluck a guitar string fixed at both bridges so sine modes oscillate without shrinking.", visual: { prompt: "Dark studio view of taut guitar string vibrating in harmonic loops between two brass frets" } },
      { id: "s5", onScreen: "Scope Limit", narration: "Separation works only for linear equations with matching boundaries; nonlinear waves need different tools.", visual: { prompt: "Side-by-side comparison of calm linear string wave and steep breaking ocean wave" } },
    ],
  };
  assert.equal(checkDemoNounLeak(goodPde, pdeGrammar).level, "pass");
  assert.equal(checkSceneGrounding(goodPde).level, "pass");
  assert.equal(checkVisualDiversity(goodPde).level, "pass");
  assert.equal(checkBadSpeech(goodPde).level, "pass");
  const goodAll = runSceneGates(goodPde, { mode: "teaching", grammar: pdeGrammar, range: [30, 50], topic: "How to solve PDEs, two real examples" });
  assert.equal(goodAll.find(g => g.name === "example-coverage")?.level, "pass");
  assert.equal(goodAll.find(g => g.name === "worked-steps")?.level, "pass");
});

test("documentary and story gates enforce timeline anchors and cast lock continuity", () => {
  const tb = loadArtStyle("anatomy-token-bucket");
  const histGrammar = extractStyleGrammar(tb, "The 1911 race to the South Pole");
  const goodDoc: Script = {
    title: "Race to the South Pole",
    format: "stickman-doc",
    hook: "December 1911 changed polar exploration forever.",
    cta: "Would you have trusted dogs or tractors on the ice?",
    scenes: [
      { id: "s1", onScreen: "Oct 1911 · Bay of Whales", narration: "In October 1911, Roald Amundsen left the Bay of Whales with sled dogs.", visual: { prompt: "Wide map of Antarctica showing Bay of Whales depot flags and sled route" } },
      { id: "s2", onScreen: "Nov 1911 · Ross Ice Shelf", narration: "Robert Falcon Scott started days later from Cape Evans on the Ross Ice Shelf.", visual: { prompt: "Isometric coastline chart plotting Beardmore Glacier route with supply markers" } },
      { id: "s3", onScreen: "14 Dec 1911 · South Pole", narration: "Amundsen reached the South Pole on December 14, 1911 and pitched a black tent.", visual: { prompt: "Low-angle windswept snow plain with lone canvas tent and Norwegian pennant" } },
      { id: "s4", onScreen: "17 Jan 1912 · Discovery", narration: "Thirty-four days later, Scott's team spotted the tent and knew they had arrived second.", visual: { prompt: "Close-up of weathered compass beside tent rope buried in drifting snow" } },
    ],
  };
  const docGates = runSceneGates(goodDoc, { mode: "documentary", grammar: histGrammar, range: [20, 45], topic: "The 1911 race to the South Pole" });
  assert.equal(docGates.find(g => g.name === "demo-noun-leak")?.level, "pass");
  assert.equal(docGates.find(g => g.name === "timeline-anchors")?.level, "pass");

  const leakyStory: Script = {
    title: "The Harbor Key",
    format: "drama",
    hook: "That brass key wasn't yours.",
    cta: "Who unlocked the boathouse?",
    cast: [{ id: "mira", name: "Mira", voice: "female", look: "woman in red wool coat" }],
    locks: [{ id: "mira", label: "Mira", phrase: "woman in red wool coat" }],
    scenes: [
      { id: "s1", narration: "Mira slid the key across the wet table.", visual: { prompt: "Close-up of Mira dropping a brass token into a slotted glass cylinder", uses: [] } },
      { id: "s2", narration: "The harbor bell struck nine.", visual: { prompt: "Foggy wooden pier with glowing brass bell", uses: [] } },
      { id: "s3", narration: "A shadow crossed the boathouse planks.", visual: { prompt: "Low angle of wet cedar door creaking open", uses: [] } },
      { id: "s4", narration: "Inside, the lantern was still warm.", visual: { prompt: "Glass oil lantern flickering on an empty oak desk", uses: [] } },
    ],
  };
  const storyGates = runSceneGates(leakyStory, { mode: "story", grammar: histGrammar, range: [12, 30], topic: "The harbor key mystery" });
  assert.equal(storyGates.find(g => g.name === "demo-noun-leak")?.level, "fail");
  assert.equal(storyGates.find(g => g.name === "cast-lock-consistency")?.level, "warn");
});

test("buildExplainerPrompt passes grounded sceneFrame and strips raw demo HTML cloning", () => {
  const nml = loadArtStyle("neural-matrix-lattice");
  const grammar = extractStyleGrammar(nml, "How to solve PDEs, two real examples");
  const { system, user } = buildExplainerPrompt({
    styleSlug: nml.explainerExample!,
    styleLabel: nml.label,
    styleGrammar: grammar,
    topic: "How to solve PDEs, two real examples",
    title: "Solve PDEs",
    duration: 90,
    mode: "film",
    shots: [
      {
        id: "s1",
        start: 0,
        end: 6,
        title: "Copper Rod",
        narration: "Heat spreads along a metal rod.",
        visualPrompt: "1D brushed copper rod with glowing left tip",
        setting: "Dark studio lab bench",
        subjects: ["copper rod", "temperature axis"],
        action: "heat diffuses left to right",
        before: "hot tip isolated",
        after: "smooth orange-to-blue gradient",
        groundingDetails: ["u(x,t)", "T=0 at ends"],
        transitionFromPrev: "opening establishing push-in",
        onScreen: "u_t = α u_xx",
      },
    ],
  });
  assert.ok(user.includes("DRAW: 1D brushed copper rod with glowing left tip"));
  assert.ok(user.includes("SETTING: Dark studio lab bench"));
  assert.ok(user.includes("SUBJECTS: copper rod, temperature axis"));
  assert.ok(user.includes("DETAILS: u(x,t), T=0 at ends"));
  assert.ok(system.includes("4 NON-OVERLAPPING BANDS"));
  assert.ok(system.includes("switch (shotIdx)"));
  assert.ok(!system.includes("REFERENCE DEMO (quality bar only"), "must not dump raw demo HTML");
  assert.ok(system.includes("DO NOT COPY REFERENCE DEMO OBJECTS/NOUNS"));
});

test("lintGraphic catches demo-noun leaks and mid-video style drift (polarity + font)", () => {
  const tb = loadArtStyle("anatomy-token-bucket");
  const grammar = extractStyleGrammar(tb, "How photosynthesis works");
  assert.ok(lintGraphic({ html: `<svg style="background:#050608"><text>brass tokens</text></svg>`, js: "" }, 5, { grammar, topicText: "How photosynthesis works" }).some(x => /banned template demo noun/.test(x)));
  assert.ok(lintGraphic({ html: `<svg style="background:#050608"><text>sunlight</text></svg>`, js: "" }, 5, { grammar, topicText: "How photosynthesis works" }).some(x => /flips the locked LIGHT style polarity/.test(x)));
  assert.ok(lintGraphic({ html: `<svg><text font-family="Comic Sans MS">leaf</text></svg>`, js: "" }, 5, { grammar, topicText: "How photosynthesis works" }).some(x => /off-style font-family/.test(x)));
  assert.deepEqual(lintGraphic({ html: `<svg><text class="mono">CHLOROPLAST</text></svg>`, js: "" }, 5, { grammar, topicText: "How photosynthesis works" }), []);
});

test("rubric totals 100 and parseReview stays backwards-compatible with legacy review JSON", () => {
  const sum = Object.values(DIMENSIONS).reduce((a, b) => a + b, 0);
  assert.equal(sum, 100);
  const script: Script = {
    title: "Test", format: "animated-story", hook: "Hook line", cta: "What next?",
    scenes: [
      { id: "s1", narration: "One.", visual: { prompt: "Wide shot of road" } },
      { id: "s2", narration: "Two.", visual: { prompt: "Close-up of lantern" } },
      { id: "s3", narration: "Three.", visual: { prompt: "Door opening" } },
    ],
  };
  const legacy = {
    scores: {
      hook: { score: 10, evidence: "a" },
      causality: { score: 10, evidence: "b" },
      specificity: { score: 10, evidence: "c" },
      voice: { score: 8, evidence: "d" },
      visual: { score: 12, evidence: "e" },
      pacing: { score: 8, evidence: "f" },
      fidelity: { score: 6, evidence: "g" },
      format_fit: { score: 6, evidence: "h" },
    },
    issues: [],
    claims: [],
  };
  const parsed = parseReview(legacy, script, "test");
  assert.equal(parsed.scores.visual_storytelling.score, 12);
  assert.ok(parsed.scores.grounding_depth.score > 0);
});

test("golden Vampire Bats benchmark script passes demo-leak and grounding gates when present", () => {
  const p = join(homedir(), ".local/share/shark-shorts-studio/workspace/projects/2026-12-18-how-vampire-bats-share-blood-meals/script.json");
  if (!existsSync(p)) return;
  const script = JSON.parse(readFileSync(p, "utf8")) as Script;
  const briefPath = join(homedir(), ".local/share/shark-shorts-studio/workspace/projects/2026-12-18-how-vampire-bats-share-blood-meals/brief.json");
  const brief = existsSync(briefPath) ? JSON.parse(readFileSync(briefPath, "utf8")) : { topic: script.title };
  const style = brief.style ? loadArtStyle(brief.style) : undefined;
  const grammar = extractStyleGrammar(style, brief.topic);
  assert.equal(checkDemoNounLeak(script, grammar).level, "pass");
  assert.equal(checkSceneGrounding(script).level, "pass");
  assert.equal(checkVisualDiversity(script).level, "pass");
});

test("all 244 styles have valid format ids, and story formats include native HyperFrames code styles", () => {
  const styles = listArtStyles();
  const valid = new Set<string>(FORMAT_IDS);
  for (const s of styles) {
    for (const f of s.formats) {
      assert.ok(valid.has(f), `${s.id} has invalid format "${f}"`);
    }
  }
  for (const storyFmt of ["animated-story", "drama", "mythic"] as const) {
    const codeStyles = styles.filter(s => !s.explainerExample && s.graphics === "code" && s.formats.includes(storyFmt));
    assert.ok(codeStyles.length >= 4, `expected native HyperFrames code styles for ${storyFmt}, got ${codeStyles.length}`);
  }
  const film = styles.filter(s => !!s.explainerExample);
  const code = styles.filter(s => !s.explainerExample && s.graphics === "code");
  const imgs = styles.filter(s => !s.explainerExample && s.graphics === "images");
  assert.equal(film.length, 132);
  assert.equal(code.length, 108);
  assert.deepEqual(imgs.map(s => s.id).sort(), ["cinematic-drama", "painterly", "photo-real", "picture-book"]);
  for (const id of ["stick-comic-panel", "stick-cozy-pastel", "stick-historical-sepia", "stick-myth-woodcut", "stick-noir-silhouette"]) {
    assert.equal(loadArtStyle(id).graphics, "code", `${id} should draw in code`);
  }
});

test("static-first image provider supports auto fallback and keeps Veo slot off by default; LLMs advertise vision/imageGen", async () => {
  assert.equal(videoProviderStatus().enabled, false);
  const savedOai = process.env.OPENAI_API_KEY;
  const savedGem = process.env.GEMINI_API_KEY;
  const savedGoo = process.env.GOOGLE_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  try {
    assert.equal(await generateImage("auto", "test prompt", "/tmp/unused"), null);
  } finally {
    if (savedOai !== undefined) process.env.OPENAI_API_KEY = savedOai;
    if (savedGem !== undefined) process.env.GEMINI_API_KEY = savedGem;
    if (savedGoo !== undefined) process.env.GOOGLE_API_KEY = savedGoo;
  }
  const provs = listProviders("mock");
  assert.equal(provs.find(p => p.id === "gemini")?.vision, true);
  assert.equal(provs.find(p => p.id === "gemini")?.imageGen, true);
  assert.equal(provs.find(p => p.id === "openai")?.vision, true);
  assert.equal(provs.find(p => p.id === "openai")?.imageGen, true);
});

test("context-aware copyable image prompt packet includes style lock, arc, flow, locks, safe zone, and banned nouns", () => {
  const style = loadArtStyle("painterly");
  const fakePr: any = {
    slug: "test-lighthouse",
    style,
    format: { id: "animated-story", label: "Animated story" },
    config: { video: { width: 1080, height: 1920, fps: 24 }, providers: { image: "placeholder" } },
  };
  const script: Script = {
    title: "The Sealed Brass Letter",
    format: "animated-story",
    hook: "The cellar flooded before midnight.",
    cta: "Whose wax seal was on the letter?",
    styleBible: "Moody coastal gouache with storm-lantern highlights.",
    locks: [{ id: "keeper", label: "Mara", phrase: "woman in weathered yellow oilskin coat with brass storm lantern" }],
    scenes: [
      { id: "s1", narration: "The cellar flooded before midnight.", visual: { prompt: "Wide shot of stone steps descending into seawater", setting: "Stone lighthouse cellar, midnight", subjects: ["Mara", "flooded steps"], action: "holds lantern low over rising tide", before: "dry lower step", after: "black water covers third step", uses: ["keeper"] } },
      { id: "s2", narration: "Mara saw a wax-sealed tube drifting past her boots.", visual: { prompt: "Close-up of Mara reaching toward a floating brass tube", setting: "Knee-deep seawater inside cellar", subjects: ["Mara", "brass letter tube"], action: "grabs drifting cylinder", before: "tube floats past", after: "tube gripped in wet glove", uses: ["keeper"], transitionFromPrev: "match-cut from lantern reflection onto water surface" } },
      { id: "s3", narration: "She cracked the red seal beneath the lamp.", visual: { prompt: "Macro shot of red wax seal cracking open", setting: "Cellar landing dry step", subjects: ["wax seal", "folded parchment"], action: "thumb breaks wax", before: "sealed tube", after: "cracked seal reveals date 1941", uses: [] } },
    ],
  };
  const pkt = buildSceneImagePromptPacket(fakePr, script, 1, "lighthouse keeper storm cellar");
  assert.ok(pkt.prompt.includes("MASTER STYLE LOCK"));
  assert.ok(pkt.prompt.includes("FULL VIDEO ARC"));
  assert.ok(pkt.prompt.includes("Previous scene (s1) ended on:"));
  assert.ok(pkt.prompt.includes("Next scene (s3) moves to:"));
  assert.ok(pkt.prompt.includes("match-cut from lantern reflection"));
  assert.ok(pkt.prompt.includes("woman in weathered yellow oilskin coat"));
  assert.ok(pkt.prompt.includes("must stay IDENTICAL across scenes: s1, s2"));
  assert.ok(pkt.prompt.includes("NO baked-in text"));
  assert.ok(pkt.anchorHint.includes("Scene 1"));

  const sheet = buildCastSheetPrompt(fakePr, script, "lighthouse keeper storm cellar");
  assert.ok(sheet.includes("STYLE LOCK"));
  assert.ok(sheet.includes("woman in weathered yellow oilskin coat"));
});

test("validateScript normalizes comma-separated string subjects/groundingDetails from weaker LLMs", () => {
  const raw = {
    title: "String Fields Test",
    format: "explainer",
    hook: "One rule splits both problems.",
    cta: "Which step breaks first?",
    scenes: [
      { id: "s1", narration: "One rule splits both problems.", visual: { prompt: "Copper rod next to guitar string", subjects: "copper rod, guitar string", groundingDetails: "0 C clamps; 0.65 m span" } },
      { id: "s2", narration: "Step two divides variables.", visual: { prompt: "Split panel diagram", subjects: "X track, T track" } },
      { id: "s3", narration: "Step three locks boundaries.", visual: { prompt: "Clamped ends at zero" } },
    ],
  };
  const s = validateScript(raw);
  assert.deepEqual(s.scenes[0].visual.subjects, ["copper rod", "guitar string"]);
  assert.deepEqual(s.scenes[0].visual.groundingDetails, ["0 C clamps", "0.65 m span"]);
  assert.ok(buildImagePrompt(s, "s1").includes("Subjects: copper rod, guitar string"));
});

test("landscape directionCss keeps captions in top strip and kit.js respects composition dimensions", () => {
  const d = {
    concept: "Helix Lab",
    mode: "dark" as const,
    palette: { ground: "#08141e", ink: "#ecfeff", accent: "#22d3ee", accent2: "#a78bfa", dim: "#8b98a8", grid: "#2e323a" },
    fonts: { caption: "Inter", value: "Oswald", label: "IBM Plex Mono" },
    captionStyle: "sans-fill" as const,
    motif: "blueprint" as const,
    drawingNotes: "",
  };
  const cssLand = directionCss(d, 1920, 1080);
  assert.ok(cssLand.includes("top:44px;bottom:auto;left:160px;right:160px"));
  assert.ok(!cssLand.includes("top:300px"));
  const cssPort = directionCss(d, 1080, 1920);
  assert.ok(cssPort.includes("top:300px"));

  const kitSrc = readFileSync("src/pipeline/kit.js", "utf8");
  assert.ok(kitSrc.includes("var cw = opts.w || compW, ch = opts.h || compH;"));
  assert.ok(kitSrc.includes('compRoot.getAttribute("data-width")'));
  assert.ok(!kitSrc.includes("var cw = opts.w || 1080, ch = opts.h || 1920;"));
});
