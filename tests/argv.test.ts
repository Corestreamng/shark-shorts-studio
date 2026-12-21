import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArgv } from "../src/lib/argv.ts";

test("--length consumes its value and does not leak it into the positionals", () => {
  const { opts, pos } = parseArgv(["new", "howto", "why octopuses have three hearts", "--style", "st", "--length", "60"]);
  assert.equal(opts["--length"], "60", "value flag keeps its value");
  assert.deepEqual(pos, ["howto", "why octopuses have three hearts"], "no '60' fragment appended to the topic");
  assert.equal(opts["--style"], "st");
});

test("--seconds is also a value flag", () => {
  const { opts, pos } = parseArgv(["new", "drama", "x", "--seconds", "90"]);
  assert.equal(opts["--seconds"], "90");
  assert.deepEqual(pos, ["drama", "x"]);
});

test("unknown --flags stay boolean and their argument is a positional", () => {
  const { cmd, opts, pos } = parseArgv(["run", "slug", "--force", "--weird", "60"]);
  assert.equal(cmd, "run");
  assert.equal(opts["--force"], true);
  assert.equal(opts["--weird"], true, "an unlisted flag is a toggle");
  assert.deepEqual(pos, ["slug", "60"], "the token after an unlisted flag is positional");
});

test("--set and --char collect every occurrence in order", () => {
  const { setFlags, charFlags } = parseArgv(["new", "f", "t", "--set", "a=1", "--char", "n1:p1", "--set", "b=2", "--char", "n2"]);
  assert.deepEqual(setFlags, ["a=1", "b=2"]);
  assert.deepEqual(charFlags, ["n1:p1", "n2"]);
});

test("a value flag with no following token becomes an empty string, not a crash", () => {
  const { opts } = parseArgv(["new", "f", "t", "--length"]);
  assert.equal(opts["--length"], "");
});
