import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

// Everything happens inside throw-away folders: the real home, shell files and PATH are never touched.
const tmp = mkdtempSync(join(tmpdir(), "sss-cli-"));
process.env.SHARK_SHORTS_STUDIO_DATA = join(tmp, "data");
delete process.env.STUDIO_IN_CONTAINER; delete process.env.SHARK_SHORTS_STUDIO_CLI;
const { cliInstall, cliRemove, cliStatus, pathListAdd, pathListRemove, CLI_NAME } = await import("../src/lib/cli-install.ts");

const fresh = () => { const home = mkdtempSync(join(tmp, "home-")); return { home, e: { platform: "linux" as const, home, sysBin: join(home, "no-system-bin"), path: ["/usr/bin", "/bin"].join(delimiter) } }; };
const shim = (home: string) => join(home, ".local", "bin", CLI_NAME);

test("status reads only: it writes no files", () => {
  const { home, e } = fresh();
  const s = cliStatus(e);
  assert.equal(s.available, true); assert.equal(s.installed, false); assert.equal(s.ready, false);
  assert.equal(existsSync(shim(home)), false);
});

test("install makes one forwarding command and appends (never prepends) ~/.local/bin to the shell startup", () => {
  const { home, e } = fresh();
  writeFileSync(join(home, ".bashrc"), "export FOO=1\n");
  const s = cliInstall(e);
  assert.equal(s.installed, true); assert.equal(s.ready, true);
  assert.match(readFileSync(shim(home), "utf8"), /^#!\/bin\/sh\n# shark-shorts-studio cli shim/);
  const rc = readFileSync(join(home, ".bashrc"), "utf8");
  assert.match(rc, /^export FOO=1\n/, "the user's own lines are untouched");
  assert.match(rc, /export PATH="\$PATH:\$HOME\/\.local\/bin"/, "appended after existing PATH, so it can't shadow anything");
  assert.doesNotMatch(rc, /PATH="\$HOME\/\.local\/bin:/);
});

test("installing twice changes nothing more", () => {
  const { home, e } = fresh();
  writeFileSync(join(home, ".bashrc"), "");
  cliInstall(e); const once = readFileSync(join(home, ".bashrc"), "utf8");
  cliInstall(e);
  assert.equal(readFileSync(join(home, ".bashrc"), "utf8"), once);
  assert.equal(once.split(">>> shark-shorts-studio").length - 1, 1);
});

test("if ~/.local/bin is already on PATH, shell files are not edited", () => {
  const { home, e } = fresh();
  writeFileSync(join(home, ".bashrc"), "# mine\n");
  cliInstall({ ...e, path: [join(home, ".local", "bin"), "/usr/bin"].join(delimiter) });
  assert.equal(readFileSync(join(home, ".bashrc"), "utf8"), "# mine\n");
});

test("a file we didn't create is never overwritten", () => {
  const { home, e } = fresh();
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  writeFileSync(shim(home), "#!/bin/sh\necho someone elses\n");
  assert.throws(() => cliInstall(e), /not created by this app/);
  assert.match(readFileSync(shim(home), "utf8"), /someone elses/);
});

test("remove deletes only what was added and leaves the user's lines", () => {
  const { home, e } = fresh();
  writeFileSync(join(home, ".zshrc"), "alias ll='ls -l'\n");
  cliInstall(e);
  const s = cliRemove(e);
  assert.equal(s.installed, false);
  assert.equal(existsSync(shim(home)), false);
  assert.equal(readFileSync(join(home, ".zshrc"), "utf8"), "alias ll='ls -l'\n");
});

test("with no shell startup files, macOS gets .zshrc and Linux gets .profile", () => {
  const a = fresh(); cliInstall({ ...a.e, platform: "darwin" });
  assert.equal(existsSync(join(a.home, ".zshrc")), true);
  const b = fresh(); cliInstall(b.e);
  assert.equal(existsSync(join(b.home, ".profile")), true);
});

test("a server/container engine can't change the PATH of the person using the app", () => {
  process.env.STUDIO_IN_CONTAINER = "1";
  const { e } = fresh();
  assert.equal(cliStatus(e).available, false);
  assert.throws(() => cliInstall(e));
  delete process.env.STUDIO_IN_CONTAINER;
});

test("Windows PATH list helpers add once, compare case-insensitively, and remove only that entry", () => {
  const dir = "C:\\Program Files\\Shark Shorts Studio\\bin";
  const base = "C:\\Windows;C:\\Tools";
  const added = pathListAdd(base, dir);
  assert.equal(added, `${base};${dir}`);
  assert.equal(pathListAdd(added, dir.toUpperCase() + "\\"), added, "already there (case and trailing slash ignored)");
  assert.equal(pathListRemove(added, dir), base);
});

test("a command installed by a system package (deb/rpm) is recognised and left alone", () => {
  const { home, e } = fresh();
  mkdirSync(e.sysBin, { recursive: true }); writeFileSync(join(e.sysBin, CLI_NAME), "");
  const s = cliInstall(e);
  assert.equal(s.bySystem, true); assert.equal(s.ready, true);
  assert.equal(existsSync(shim(home)), false, "nothing is added when the package already provides the command");
});
