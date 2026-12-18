import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { voiceFor } from "../src/pipeline/voice.ts";
import { nodeInputs } from "../src/engine/graph.ts";
import { commitScript, diffScripts } from "../src/engine/history.ts";
import { activeModelOf, agyBin, listProviders, parseAgyCli } from "../src/providers/llm.ts";
import { cleanConversation } from "../src/engine/brief.ts";
import { systemPrompt } from "../src/pipeline/prompts.ts";
import { loadFormat, type Project } from "../src/project.ts";
import { loadArtStyle } from "../src/styles.ts";
import { DEFAULT_PACE } from "../src/pipeline/pace.ts";
import type { Script } from "../src/types.ts";

function fakeProj(dir: string): Project {
  const format = loadFormat("explainer");
  return {
    slug: "cast-test",
    dir,
    p: (...parts: string[]) => join(dir, ...parts),
    config: {
      channel: { name: "Test", handle: "@test", niche: "tech", watermark: false },
      providers: { llm: "agy", tts: "kokoro", image: "placeholder" },
      voice: {
        kokoroVoice: "af_heart",
        elevenlabsVoiceId: "",
        wordsPerSecond: 3.0,
        language: "en",
        pace: DEFAULT_PACE,
        roles: { male: { kokoroVoice: "am_michael" }, female: { kokoroVoice: "af_bella" } },
      },
      video: { width: 1080, height: 1920, fps: 24 },
      audio: { targetLufs: -16, musicVolume: 0.1 },
    },
    format,
    style: null,
    styleOptions: {},
    dramaStyle: null,
  };
}

test("voiceFor honors per-character Kokoro/Piper overrides over shared role defaults", () => {
  const dir = mkdtempSync(join(tmpdir(), "cast-voice-"));
  try {
    const pr = fakeProj(dir);
    const script: Script = {
      title: "NVIDIA GPU Check",
      format: "explainer",
      hook: "Did NVIDIA lock half your GPU?",
      cta: "Follow for more.",
      cast: [
        { id: "max", name: "Max", voice: "male", kokoroVoice: "am_adam" },
        { id: "greg", name: "Greg", voice: "male", kokoroVoice: "bm_george" },
        { id: "alex", name: "Alex", voice: "male" },
      ],
      scenes: [
        { id: "s1", narration: "Hey Greg!", visual: { prompt: "terminal" }, lines: [{ speaker: "max", text: "Hey Greg!" }] },
        { id: "s2", narration: "Half rate on FP32.", visual: { prompt: "spec" }, lines: [{ speaker: "greg", text: "Half rate on FP32." }] },
        { id: "s3", narration: "Right!", visual: { prompt: "chip" }, lines: [{ speaker: "alex", text: "Right!" }] },
      ],
    };
    assert.equal(voiceFor(pr, script, "max").kokoroVoice, "am_adam");
    assert.equal(voiceFor(pr, script, "greg").kokoroVoice, "bm_george");
    assert.equal(voiceFor(pr, script, "alex").kokoroVoice, "am_michael");
    assert.equal(voiceFor(pr, script, "narrator").kokoroVoice, "af_heart");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("changing one character's voice only invalidates scenes where that speaker talks", () => {
  const dir = mkdtempSync(join(tmpdir(), "cast-graph-"));
  try {
    const pr = fakeProj(dir);
    const sA: Script = {
      title: "GPU Talk",
      format: "explainer",
      hook: "Lock check.",
      cta: "Ask Greg.",
      cast: [
        { id: "max", name: "Max", voice: "male", kokoroVoice: "am_adam" },
        { id: "greg", name: "Greg", voice: "male", kokoroVoice: "bm_george" },
      ],
      scenes: [
        { id: "s1", narration: "Wait Max line.", visual: { prompt: "p1" }, lines: [{ speaker: "max", text: "Wait Max line." }] },
        { id: "s2", narration: "Only Greg speaks.", visual: { prompt: "p2" }, lines: [{ speaker: "greg", text: "Only Greg speaks." }] },
        { id: "s3", narration: "Both talk.", visual: { prompt: "p3" }, lines: [{ speaker: "max", text: "Both" }, { speaker: "greg", text: "talk." }] },
      ],
    };
    commitScript(pr, sA, "initial");
    const beforeS1 = JSON.stringify(nodeInputs(pr, "voice:s1"));
    const beforeS2 = JSON.stringify(nodeInputs(pr, "voice:s2"));
    const beforeS3 = JSON.stringify(nodeInputs(pr, "voice:s3"));

    const sB: Script = JSON.parse(JSON.stringify(sA));
    sB.cast![1].kokoroVoice = "bm_daniel";
    const res = commitScript(pr, sB, "changed greg voice");
    assert.ok(res.changes.some(c => c.field === "cast Greg"));

    assert.equal(JSON.stringify(nodeInputs(pr, "voice:s1")), beforeS1);
    assert.notEqual(JSON.stringify(nodeInputs(pr, "voice:s2")), beforeS2);
    assert.notEqual(JSON.stringify(nodeInputs(pr, "voice:s3")), beforeS3);

    const sC: Script = JSON.parse(JSON.stringify(sB));
    sC.scenes[0].lines = [{ speaker: "greg", text: "Wait Max line." }];
    const tagDiff = diffScripts(sB, sC);
    assert.ok(tagDiff.some(c => c.scene === "s1" && c.field === "lines"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("agy native CLI provider parses JSON responses and exposes model config", () => {
  const out = parseAgyCli({ status: 0, stdout: '{"status":"SUCCESS","response":"{\\"ok\\":true}\\n"}' });
  assert.equal(out.trim(), '{"ok":true}');
  assert.throws(() => parseAgyCli({ status: 1, stdout: '{"status":"ERROR","error":"quota exceeded"}' }), /usage limit/i);
  const agyProv = listProviders("agy").find(p => p.id === "agy");
  assert.ok(agyProv);
  assert.equal(activeModelOf("agy").envKey, "AGY_MODEL");
  // agyBin returns string or null cleanly without throwing
  const b = agyBin();
  assert.ok(b === null || typeof b === "string");
});

test("conversation script generation options enable character depth & sparse name-calling by default", () => {
  const fmt = loadFormat("explainer");
  const defPrompt = systemPrompt(fmt, {});
  assert.match(defPrompt, /distinct CHARACTER/);
  assert.match(defPrompt, /call each other by name ONLY when relevant/i);
  assert.match(defPrompt, /NEVER forcing names into every turn/i);

  const cleaned = cleanConversation({
    characters: [{ name: "  Max  ", persona: "skeptical gamer", role: "male", kokoroVoice: "am_adam" }],
  });
  assert.equal(cleaned?.addressByName, true);
  assert.equal(cleaned?.characterDepth, true);
  assert.equal(cleaned?.characters?.[0]?.name, "Max");
  assert.equal(cleaned?.characters?.[0]?.persona, "skeptical gamer");

  const offPrompt = systemPrompt(fmt, { conversation: { addressByName: false, characterDepth: false, characters: cleaned?.characters } });
  assert.match(offPrompt, /do NOT have speakers call each other by name/i);
  assert.match(offPrompt, /without theatrical banter/i);
  assert.match(offPrompt, /Max \(male\) \[kokoroVoice: am_adam\]: skeptical gamer/);

  const styledPrompt = systemPrompt(fmt, {
    style: loadArtStyle("frosted-terminal-cli"),
    conversation: { presetId: "systems-pair", dynamicTone: "pitch-skeptic" },
  });
  assert.match(styledPrompt, /Devon \(male\) \[kokoroVoice: am_onyx\]/);
  assert.match(styledPrompt, /Aria \(female\) \[kokoroVoice: af_sarah\]/);
  assert.match(styledPrompt, /CONVERSATION DYNAMIC \/ VIBE: pitch-skeptic/i);
});
