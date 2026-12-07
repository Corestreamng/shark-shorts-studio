import { test } from "node:test";
import assert from "node:assert/strict";
import { validateScript, extractJson } from "../src/pipeline/validate.ts";
import { scriptChecks } from "../src/pipeline/qa.ts";
import { chunkWords } from "../src/pipeline/compose.ts";
import { estimateWords } from "../src/providers/tts.ts";

const good = {
  title: "Peel garlic fast", format: "howto", hook: "Peel garlic in ten seconds.", cta: "Which step do you skip?",
  scenes: [1, 2, 3, 4].map(i => ({ id: `s${i}`, narration: i === 1 ? "Peel garlic in ten seconds. Watch this." : `Step ${i} does one thing.`, visual: { prompt: "garlic", motion: i % 2 ? "push-in" : "rise" } })),
};

test("validateScript accepts a good script and reports every problem in a bad one", () => {
  validateScript(good);
  assert.throws(() => validateScript({ ...good, scenes: [] }), /scenes must have/);
  assert.throws(() => validateScript({ ...good, hook: "" }), /hook/);
});

test("extractJson handles fenced and bare JSON", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('here: {"a":2} done'), { a: 2 });
});

test("scriptChecks flags generic openers, begging CTAs and mock scripts", () => {
  const bad = { ...good, title: "[mock] x", hook: "Hey guys welcome back", cta: "Like and subscribe!" } as any;
  const r = scriptChecks(bad, null, 3, [25, 50]);
  const failing = r.filter(c => c.level !== "pass").map(c => c.name);
  assert.ok(failing.includes("no-generic-opener") && failing.includes("cta-not-begging") && failing.includes("mock-script"));
  assert.ok(scriptChecks(good as any, null, 3, [25, 50]).every(c => c.level === "pass"));
});

test("estimateWords covers the whole duration monotonically", () => {
  const w = estimateWords("One two, three four five.", 4);
  assert.equal(w.length, 5);
  assert.ok(Math.abs(w[4].end - 4) < 1e-9);
  for (let i = 1; i < w.length; i++) assert.ok(w[i].start >= w[i - 1].end - 1e-9);
});

test("chunkWords breaks on punctuation and max size", () => {
  const words = "a b c, d e f g".split(" ").map((text, i) => ({ text, start: i, end: i + 1 }));
  const c = chunkWords(words, 3);
  assert.deepEqual(c.map(x => x.length), [3, 3, 1]);
});
