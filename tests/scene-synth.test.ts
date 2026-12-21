import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lintGraphic } from "../src/pipeline/graphics.ts";
import { synthesizeSceneGraphic } from "../src/pipeline/scene-synth.ts";
import { loadArtStyle } from "../src/styles.ts";
import { createProject } from "../src/engine/brief.ts";
import { WORK } from "../src/lib/util.ts";
import { loadFormat, type Project } from "../src/project.ts";
import { DEFAULT_PACE } from "../src/pipeline/pace.ts";
import { composeStage } from "../src/pipeline/compose.ts";
import { directStage } from "../src/pipeline/direction.ts";
import type { Script, Timing } from "../src/types.ts";

const ALL_STYLES = [
  "night-lab", "blueprint", "bar-race", "isometric-teardown", "astro-orbit",
  "stickman-minimal", "risograph", "pixel-rpg", "kinetic-type", "telestrator", "dark-documentary",
  "frosted-terminal-cli", "prism-vector-cosmos", "silicon-empire-docu", "pastel-logistics-econ",
  "orbital-drive-cutaway", "margin-quote-highlight", "optical-liquid-glass", "noir-vault-diorama",
];

function makeFakeProject(dir: string, styleId: string): Project {
  const style = loadArtStyle(styleId);
  const format = loadFormat("explainer");
  return {
    slug: `test-${styleId}`,
    dir,
    p: (...parts: string[]) => join(dir, ...parts),
    config: {
      channel: { name: "Test", handle: "@test", niche: "tech", watermark: false },
      providers: { llm: "mock", tts: "kokoro", image: "placeholder" },
      voice: { elevenlabsVoiceId: "", wordsPerSecond: 3.0, language: "en", pace: DEFAULT_PACE },
      video: { width: 1080, height: 1920, fps: 24 },
      audio: { targetLufs: -16, musicVolume: 0.1 },
    },
    format: { ...format, theme: { ...format.theme, ...(style.theme ?? {}) } },
    style,
    styleOptions: {},
    dramaStyle: null,
  };
}

test("synthesizeSceneGraphic emits lint-clean graphics across all 8 catalog categories + legacy aliases", () => {
  const dir = mkdtempSync(join(tmpdir(), "synth-"));
  try {
    const script: Script = {
      title: "Did NVIDIA Lock Half Your GPU?",
      format: "explainer",
      hook: "Did NVIDIA lock half your GPU?",
      cta: "Follow for more.",
      cast: [
        { id: "max", name: "Max", voice: "male" },
        { id: "greg", name: "Greg", voice: "male" },
      ],
      scenes: [
        {
          id: "s1",
          narration: "Did NVIDIA lock half your GPU? The spec sheet shows FP16 at full rate and FP32 at half speed.",
          onScreen: "HALF TRUE",
          visual: { prompt: "NVIDIA spec sheet and rubber stamp verdict", motion: "static" },
          lines: [
            { speaker: "max", text: "Did NVIDIA lock half your GPU?" },
            { speaker: "greg", text: "The spec sheet shows FP16 at full rate and FP32 at half speed." },
          ],
        },
        {
          id: "s2",
          narration: "Einstein showed gravity curves spacetime, slowing atomic clocks deeper in the well by 470 nanoseconds.",
          onScreen: "Delta tau / tau",
          visual: { prompt: "Curved spacetime grid orbit and clock plot", motion: "static" },
        },
        {
          id: "s3",
          narration: "Arsenal beat Bournemouth 4-1 despite trailing shots 18 to 13 inside the six-yard box.",
          onScreen: "SHOTS 18 - 13",
          visual: { prompt: "Match pitch tactical box tokens and trajectory", motion: "static" },
        },
      ],
    };

    for (const styleId of ALL_STYLES) {
      const pr = makeFakeProject(dir, styleId);
      for (const sc of script.scenes) {
        const g = synthesizeSceneGraphic(pr, script, sc.id);
        const words = sc.narration.trim().split(/\s+/).filter(Boolean);
        assert.deepEqual(lintGraphic(g, words.length), [], `${styleId}/${sc.id} failed lint`);
        assert.equal(/\btransformOrigin\s*:\s*['"][^'"]*px['"]/i.test(g.js), false, `${styleId}/${sc.id} used px transformOrigin`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("composeStage renders paper-card / match-pitch and arcade-outline / retro-desk cleanly", async () => {
  for (const [styleId, expectedBgNeedle, expectedCapClass] of [
    ["pitch-tactical-board", "#142b47", "paper-card"],
    ["frosted-terminal-cli", "#0b1812", "arcade-outline"],
  ] as const) {
    const dir = mkdtempSync(join(tmpdir(), `cmp-${styleId}-`));
    try {
      const pr = makeFakeProject(dir, styleId);
      writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "explainer", topic: "Test Topic", style: styleId }));
      const script: Script = {
        title: "Test Topic", format: "explainer", hook: "Test hook.", cta: "Done.",
        cast: [{ id: "max", name: "Max", voice: "male" }, { id: "greg", name: "Greg", voice: "male" }],
        scenes: [{
          id: "s1",
          narration: "One two three four",
          visual: { prompt: "Spec sheet check", motion: "static" },
          lines: [{ speaker: "max", text: "One two" }, { speaker: "greg", text: "three four" }],
        }],
      };
      writeFileSync(join(dir, "script.json"), JSON.stringify(script));
      const timing: Timing = {
        scenes: [{ id: "s1", start: 0, duration: 2.0 }],
        words: [{ text: "One", start: 0, end: 0.4 }, { text: "two", start: 0.4, end: 0.8 }, { text: "three", start: 0.9, end: 1.4 }, { text: "four", start: 1.4, end: 1.9 }],
        total: 2.0,
      };
      writeFileSync(join(dir, "timing.json"), JSON.stringify(timing));
      const audioDir = join(dir, "audio");
      rmSync(audioDir, { recursive: true, force: true });
      mkdirSync(audioDir, { recursive: true });
      mkdirSync(join(dir, "assets"), { recursive: true });
      writeFileSync(join(audioDir, "mix.m4a"), "dummy");
      const g = synthesizeSceneGraphic(pr, script, "s1");
      writeFileSync(join(dir, "assets", "s1.graphic.json"), JSON.stringify({ ...g, at: new Date().toISOString(), provider: "mock" }));
      await directStage(pr, { force: true });
      composeStage(pr, true);
      const html = readFileSync(join(dir, "video", "index.html"), "utf8");
      assert.ok(html.includes('class="stage-bg"'), `${styleId} missing stage-bg`);
      assert.ok(html.includes('id="stage-gl"'), `${styleId} missing shared WebGL canvas`);
      assert.ok(html.includes(expectedBgNeedle), `${styleId} missing ${expectedBgNeedle}`);
      assert.ok(html.includes(`class="clip cap ${expectedCapClass}`), `${styleId} missing caption class ${expectedCapClass}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("user desired durationSeconds propagates to targetSeconds and system prompt", async () => {
  const { openProject } = await import("../src/project.ts");
  const { systemPrompt } = await import("../src/pipeline/prompts.ts");
  const slug = createProject({ format: "explainer", topic: "custom 95s test", style: "prism-vector-cosmos", durationSeconds: 95 });
  try {
    const pr = openProject(slug);
    assert.deepEqual(pr.format.targetSeconds, [81, 109]);
    const prompt = systemPrompt(pr.format, pr);
    assert.match(prompt, /Target duration: ~95 seconds/);
  } finally {
    rmSync(join(WORK, "projects", slug), { recursive: true, force: true });
  }
});
