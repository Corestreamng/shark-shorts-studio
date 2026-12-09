import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir, platform } from "node:os";
import { join } from "node:path";

// All three OS roots point inside one temp dir, so the test is the same on Linux, macOS and Windows.
const home = mkdtempSync(join(tmpdir(), "sss-"));
process.env.HOME = home; process.env.USERPROFILE = home; process.env.XDG_DATA_HOME = join(home, "xdg"); process.env.LOCALAPPDATA = join(home, "local");
delete process.env.SHARK_SHORTS_STUDIO_DATA; delete process.env.SHORTS_STUDIO_DATA;
const { dataDir } = await import("../src/lib/paths.ts");
const root = platform() === "win32" ? process.env.LOCALAPPDATA! : platform() === "darwin" ? join(home, "Library", "Application Support") : process.env.XDG_DATA_HOME!;

test("new installs use the Shark Shorts Studio folder", () => {
  assert.equal(dataDir(), join(root, "shark-shorts-studio"));
});

test("an existing pre-rename folder keeps being used (the downloaded voice is not orphaned)", () => {
  mkdirSync(join(root, "shorts-studio"), { recursive: true });
  assert.equal(dataDir(), join(root, "shorts-studio"));
  mkdirSync(join(root, "shark-shorts-studio"), { recursive: true });
  assert.equal(dataDir(), join(root, "shark-shorts-studio"), "once the new folder exists it wins");
});

test("environment overrides win, old and new names both accepted", () => {
  process.env.SHORTS_STUDIO_DATA = "/old/name";
  assert.equal(dataDir(), "/old/name");
  process.env.SHARK_SHORTS_STUDIO_DATA = "/new/name";
  assert.equal(dataDir(), "/new/name");
});
