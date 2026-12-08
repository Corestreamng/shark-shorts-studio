import { test } from "node:test";
import assert from "node:assert/strict";
import { enginePace, paceOf, DEFAULT_PACE } from "../src/pipeline/pace.ts";

const cfg = (tts: string, pace?: any) => ({ providers: { tts }, voice: { pace } }) as any;

test("each voice engine has its own default pace; Kokoro is not slowed like Piper", () => {
  assert.deepEqual(paceOf(cfg("piper")), DEFAULT_PACE);
  assert.ok(paceOf(cfg("kokoro")).lengthScale < 1.1, "Kokoro runs near natural speed");
  assert.ok(paceOf(cfg("kokoro")).wordsPerSecond > DEFAULT_PACE.wordsPerSecond);
});

test("a pace saved for one engine does not leak into another", () => {
  const piperSaved = { lengthScale: 1.6, sentencePause: 0.5 };          // legacy: no engine stamp = piper
  assert.equal(paceOf(cfg("piper", piperSaved)).lengthScale, 1.6);
  assert.deepEqual(paceOf(cfg("kokoro", piperSaved)), enginePace("kokoro"));
  assert.equal(paceOf(cfg("kokoro", { lengthScale: 0.9, engine: "kokoro" })).lengthScale, 0.9);
});

test("the art style's delivery still wins, and values stay clamped", () => {
  assert.equal(paceOf(cfg("kokoro"), { sentencePause: 0.6 }).sentencePause, 0.6);
  assert.equal(paceOf(cfg("kokoro", { lengthScale: 9, engine: "kokoro" })).lengthScale, 2);
});
