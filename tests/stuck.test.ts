/** A program that stops reporting is stopped with everything it started; one that keeps reporting is left alone. */
import test from "node:test";
import assert from "node:assert/strict";
import { runAsync } from "../src/lib/util.ts";

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("a stuck program and its children are stopped", async () => {
  const code = `const c=require("child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});console.log(c.pid);setInterval(()=>{},1000)`;
  const r = await runAsync(process.execPath, ["-e", code], { quiet: 1500 });
  assert.equal(r.stalled, true);
  await new Promise(ok => setTimeout(ok, 500));
  assert.equal(alive(Number(r.stdout.trim())), false, "the child is gone too");
});

test("slow but reporting is fine", async () => {
  const r = await runAsync(process.execPath, ["-e", `let n=0;const t=setInterval(()=>{console.log(n);if(++n>5)clearInterval(t)},500)`], { quiet: 2000 });
  assert.deepEqual([r.status, r.stalled], [0, undefined]);
});
