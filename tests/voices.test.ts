import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.SHARK_SHORTS_STUDIO_DATA = mkdtempSync(join(tmpdir(), "voices-"));
const { allVoices, synthesize } = await import("../src/providers/tts.ts");
const { voicesDir } = await import("../src/lib/paths.ts");

test("installed Piper voices are offered beside Kokoro's, under their own names", () => {
  mkdirSync(join(voicesDir(), "piper"), { recursive: true });
  writeFileSync(join(voicesDir(), "piper", "en_US-test-low.onnx"), "");
  assert.ok(allVoices().includes("piper:en_US-test-low"));
});

test("a Piper voice that is not installed, or a path dressed up as one, is refused in plain words", async () => {
  for (const voice of ["piper:not-here", "piper:../../etc/passwd"]) {
    await assert.rejects(synthesize("kokoro", "Hello.", join(tmpdir(), "x"), { voiceId: "", wordsPerSecond: 2.6, language: "en", kokoroVoice: voice }), /no longer available/);
  }
});
