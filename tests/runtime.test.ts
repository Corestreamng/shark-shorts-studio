import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const rt = mkdtempSync(join(tmpdir(), "sss-rt-"));
const win = process.platform === "win32";
const touch = (p: string) => { mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, ""); chmodSync(p, 0o755); };
process.env.SHARK_SHORTS_STUDIO_RUNTIME = rt;
const { bundled, isBundled, toolEnv, resolveTool } = await import("../src/lib/runtime.ts");

test("a source checkout (no runtime folder) uses the system tools", () => {
  assert.equal(bundled("ffmpeg"), null);
  assert.equal(isBundled(), false);
  assert.equal(resolveTool("ffmpeg"), "ffmpeg");
});

test("bundled ffmpeg/ffprobe/python are resolved by absolute path inside the runtime folder", () => {
  touch(join(rt, "bin", win ? "ffmpeg.exe" : "ffmpeg")); touch(join(rt, "bin", win ? "ffprobe.exe" : "ffprobe"));
  touch(win ? join(rt, "python", "python.exe") : join(rt, "python", "bin", "python3"));
  assert.ok(bundled("ffmpeg")!.startsWith(rt));
  assert.ok(bundled("python")!.startsWith(rt));
  assert.equal(resolveTool("ffprobe"), bundled("ffprobe"));
  assert.equal(resolveTool("claude"), "claude", "only our own tools are redirected");
  assert.equal(isBundled(), true);
});

test("tools get a clean environment: the user's Python/Node settings are ignored and PATH is only extended for the child", () => {
  const sys = { PATH: "/usr/bin", PYTHONPATH: "/home/me/pylibs", PYTHONHOME: "/opt/py", NODE_OPTIONS: "--require /x.js", NODE_PATH: "/n", KEEP: "1" };
  const env = toolEnv(sys);
  for (const k of ["PYTHONPATH", "PYTHONHOME", "NODE_OPTIONS", "NODE_PATH"]) assert.equal(env[k], undefined, k);
  assert.equal(env.KEEP, "1");
  assert.equal(env.PYTHONNOUSERSITE, "1");
  assert.ok(env.PATH!.startsWith(join(rt, "bin")), "our bin goes first, for this child only");
  assert.equal(sys.PATH, "/usr/bin", "the caller's environment is not modified");
  assert.equal(env.HYPERFRAMES_FFMPEG_PATH, bundled("ffmpeg"));
});
