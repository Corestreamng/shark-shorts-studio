import { test } from "node:test";
import assert from "node:assert/strict";
import { isTransient, parseClaudeCli } from "../src/providers/llm.ts";

const ok = JSON.stringify({ type: "result", subtype: "success", is_error: false, result: '{"ok":true}' });

test("claude CLI: returns the result text from the JSON envelope", () => {
  assert.equal(parseClaudeCli({ status: 0, stdout: ok, stderr: "Warning: this sign-in ends soon" }), '{"ok":true}');
});

test("claude CLI: reports the real error from stdout, not the stderr notice", () => {
  const stdout = JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, api_error_status: 529, result: "API Error: Overloaded" });
  try { parseClaudeCli({ status: 1, stdout, stderr: "Warning: this sign-in ends between …" }); assert.fail("should throw"); } catch (e: any) {
    assert.match(e.message, /529/);
    assert.match(e.message, /Overloaded/);
    assert.doesNotMatch(e.message, /sign-in/);
    assert.equal(e.transient, true);
  }
});

test("claude CLI: auth errors are not transient", () => {
  const stdout = JSON.stringify({ type: "result", subtype: "error", is_error: true, api_error_status: 401, result: "Invalid API key · Please run /login" });
  try { parseClaudeCli({ status: 1, stdout }); assert.fail("should throw"); } catch (e: any) { assert.equal(e.transient, false); }
});

test("transient classifier", () => {
  for (const s of ["429 Too Many Requests", "rate limit reached", "overloaded_error", "ETIMEDOUT", "500 internal"]) assert.ok(isTransient(s), s);
  for (const s of ["Invalid API key", "Unknown llm provider", "Invalid script JSON"]) assert.ok(!isTransient(s), s);
});

import { sentences } from "../src/providers/tts.ts";
import { wordBudget } from "../src/pipeline/prompts.ts";

test("sentences: splits on sentence ends, keeps abbreviations and decimals", () => {
  assert.deepEqual(sentences("GPS drifts. It adds up fast!"), ["GPS drifts.", "It adds up fast!"]);
  assert.deepEqual(sentences("The U.S. Air Force runs it. Clocks tick 38 microseconds faster."), ["The U.S. Air Force runs it.", "Clocks tick 38 microseconds faster."]);
  assert.deepEqual(sentences("About 3.5 km. Then e.g. this one."), ["About 3.5 km.", "Then e.g. this one."]);
  assert.deepEqual(sentences("No end mark here"), ["No end mark here"]);
});

test("word budget follows the delivery rate", () => {
  assert.deepEqual(wordBudget([130, 170], 1.8), [230, 310]);
  assert.deepEqual(wordBudget([30, 60]), [80, 160]);
});

test("claude CLI: a usage limit is a quota error (never retried), with the reset time", () => {
  const stdout = JSON.stringify({ type: "result", subtype: "success", is_error: true, api_error_status: 429, result: "You've hit your 5-hour limit · resets 6pm (Africa/Lagos)" });
  try { parseClaudeCli({ status: 1, stdout }); assert.fail("should throw"); } catch (e: any) {
    assert.equal(e.quota, true);
    assert.equal(e.transient, false);
    assert.match(e.message, /resets 6pm/);
  }
  assert.ok(!isTransient("429: You've hit your 5-hour limit"));
});
