/** The launcher used on shared hosting passes everything on, adds its options, and never wraps itself. */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { leanChrome } from "../src/pipeline/render.ts";

test("lean Chrome launcher", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "it's lean "));
  const prev = process.env.STUDIO_CHROME_SINGLE_PROCESS;
  try {
    const chrome = join(dir, "chrome");
    writeFileSync(chrome, '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
    delete process.env.STUDIO_CHROME_SINGLE_PROCESS;
    const file = leanChrome(chrome, dir);
    assert.equal(leanChrome(file, dir), file);
    const out = spawnSync(file, ["--one", "two words"], { encoding: "utf8" }).stdout.trim().split("\n");
    assert.deepEqual(out.slice(0, 2), ["--one", "two words"]);
    assert.ok(out.includes("--num-raster-threads=1"));
    assert.ok(out.includes("--renderer-process-limit=1"));
    assert.ok(!out.includes("--in-process-gpu"), "Chrome hangs with it");

    process.env.STUDIO_CHROME_SINGLE_PROCESS = "1";
    const single = leanChrome(chrome, dir);
    const sout = spawnSync(single, ["--one"], { encoding: "utf8" }).stdout.trim().split("\n");
    assert.ok(sout.includes("--single-process"));
    assert.ok(sout.includes("--num-raster-threads=1"));
    assert.ok(sout.includes("--no-zygote"));
    assert.ok(!sout.includes("--in-process-gpu"));
  } finally {
    if (prev === undefined) delete process.env.STUDIO_CHROME_SINGLE_PROCESS;
    else process.env.STUDIO_CHROME_SINGLE_PROCESS = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});
