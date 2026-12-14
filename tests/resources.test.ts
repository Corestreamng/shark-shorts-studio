import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "sss-res-"));
const data = mkdtempSync(join(tmpdir(), "sss-data-"));
process.env.SHARK_SHORTS_STUDIO_HOME = home;
process.env.SHARK_SHORTS_STUDIO_DATA = data;

const { verified, download } = await import("../src/lib/download.ts");
const { kokoroLangOf, resourcesView, moveDataDir, installStylePreviews, removeStylePreviews, installedStylePreviews, stylePreviewVideoPath, installAudioPack, removeAudioPack, installedAudioPack, KOKORO_PACKS } = await import("../src/resources.ts");
import { spawnSync } from "node:child_process";

test("kokoroLangOf maps voice prefixes and blended specs to Kokoro languages", () => {
  assert.equal(kokoroLangOf("af_heart"), "en-us");
  assert.equal(kokoroLangOf("bm_george"), "en-gb");
  assert.equal(kokoroLangOf("ef_dora"), "es");
  assert.equal(kokoroLangOf("ff_siwis"), "fr-fr");
  assert.equal(kokoroLangOf("hf_alpha:0.7,hm_omega:0.3"), "hi");
  assert.equal(kokoroLangOf("unknown_voice", "en-us"), "en-us");
});

test("download verifies sha256/size and skips already-verified files", async () => {
  const payload = Buffer.from("shark-shorts-studio-test-payload");
  const sha = createHash("sha256").update(payload).digest("hex");
  let hits = 0;
  const srv = createServer((req, res) => {
    hits++;
    if (req.url === "/bad") { res.writeHead(200); res.end("corrupted"); return; }
    res.writeHead(200, { "content-length": String(payload.length) });
    res.end(payload);
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as any).port;
  try {
    const dest = join(data, "dl", "ok.bin");
    await download(`http://127.0.0.1:${port}/ok`, dest, { sha256: sha, size: payload.length }, "ok.bin", () => {});
    assert.equal(hits, 1);
    assert.equal(await verified(dest, { sha256: sha, size: payload.length }), true);
    assert.equal(readFileSync(dest, "utf8"), payload.toString("utf8"));

    // Second call must skip without hitting the server again.
    await download(`http://127.0.0.1:${port}/ok`, dest, { sha256: sha, size: payload.length }, "ok.bin", () => {});
    assert.equal(hits, 1);
  } finally {
    srv.close();
  }
});

test("resourcesView reports expected groups and licenses", () => {
  const v = resourcesView();
  assert.equal(v.dataDir, data);
  const ids = v.items.map(i => i.id);
  assert.deepEqual(ids, ["kokoro-model", "kokoro-voices", "piper", "piper-voices", "browser", "style-previews", "audio-pack", "tools"]);
  assert.ok(KOKORO_PACKS.some(p => p.id === "es" && !p.base));
});

test("style previews download, verify sha256, extract .tar.xz and remove cleanly", async () => {
  const srcDir = mkdtempSync(join(tmpdir(), "sss-sp-src-"));
  writeFileSync(join(srcDir, "blueprint.mp4"), "fake-mp4-bytes");
  writeFileSync(join(srcDir, "blueprint.webp"), "fake-webp-bytes");
  writeFileSync(join(srcDir, "manifest.json"), JSON.stringify({ version: 2, styles: { blueprint: { mp4: "blueprint.mp4", poster: "blueprint.webp" } } }));
  const arc = join(srcDir, "style-previews.tar.xz");
  const tar = spawnSync("tar", ["-C", srcDir, "-cJf", arc, "blueprint.mp4", "blueprint.webp", "manifest.json"], { encoding: "utf8" });
  assert.equal(tar.status, 0, tar.stderr);
  const arcBytes = readFileSync(arc);
  const sha = createHash("sha256").update(arcBytes).digest("hex");
  const idx = JSON.stringify({ version: 2, file: "style-previews.tar.xz", sha256: sha, bytes: arcBytes.length, styles: 1 });

  let archiveHits = 0;
  const srv = createServer((req, res) => {
    if (req.url === "/style-previews.json") { res.writeHead(200, { "content-type": "application/json" }); res.end(idx); return; }
    if (req.url === "/style-previews.tar.xz") { archiveHits++; res.writeHead(200, { "content-length": String(arcBytes.length) }); res.end(arcBytes); return; }
    res.writeHead(404); res.end();
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as any).port;
  process.env.SHARK_SHORTS_STUDIO_PREVIEWS_URL = `http://127.0.0.1:${port}`;
  try {
    await installStylePreviews(() => {});
    assert.equal(archiveHits, 1);
    assert.equal(installedStylePreviews().installed, true);
    assert.equal(installedStylePreviews().count, 1);
    assert.ok(stylePreviewVideoPath("blueprint"));
    // Second install skips re-downloading when sha256 matches.
    await installStylePreviews(() => {});
    assert.equal(archiveHits, 1);
    removeStylePreviews();
    assert.equal(installedStylePreviews().installed, false);
    assert.equal(stylePreviewVideoPath("blueprint"), null);
  } finally {
    delete process.env.SHARK_SHORTS_STUDIO_PREVIEWS_URL;
    srv.close();
  }
});

test("audio pack download, verify sha256, extract .tar.xz and remove cleanly", async () => {
  const srcDir = mkdtempSync(join(tmpdir(), "sss-aud-src-"));
  writeFileSync(join(srcDir, "swish.ogg"), "fake-ogg-bytes");
  const arc = join(srcDir, "audio-pack.tar.xz");
  const tar = spawnSync("tar", ["-C", srcDir, "-cJf", arc, "swish.ogg"], { encoding: "utf8" });
  assert.equal(tar.status, 0, tar.stderr);
  const arcBytes = readFileSync(arc);
  const sha = createHash("sha256").update(arcBytes).digest("hex");
  const idx = JSON.stringify({ version: 1, file: "audio-pack.tar.xz", sha256: sha, bytes: arcBytes.length, count: 1 });
  const srv = createServer((req, res) => {
    if (req.url === "/audio-pack.json") { res.writeHead(200, { "content-type": "application/json" }); res.end(idx); return; }
    if (req.url === "/audio-pack.tar.xz") { res.writeHead(200, { "content-length": String(arcBytes.length) }); res.end(arcBytes); return; }
    res.writeHead(404); res.end();
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as any).port;
  process.env.SHARK_SHORTS_STUDIO_AUDIO_URL = `http://127.0.0.1:${port}`;
  try {
    await installAudioPack(() => {});
    assert.equal(installedAudioPack().installed, true);
    assert.equal(installedAudioPack().count, 1);
    removeAudioPack();
    assert.equal(installedAudioPack().installed, false);
  } finally {
    delete process.env.SHARK_SHORTS_STUDIO_AUDIO_URL;
    srv.close();
  }
});

test("moveDataDir refuses nesting inside current data folder and moves files cleanly", async () => {
  const src = join(data, "sample.txt");
  mkdirSync(data, { recursive: true });
  writeFileSync(src, "keep-me");
  await assert.rejects(() => moveDataDir(join(data, "nested"), true, () => {}), /outside/);

  const target = mkdtempSync(join(tmpdir(), "sss-moved-"));
  await moveDataDir(target, true, () => {});
  assert.equal(existsSync(join(target, "sample.txt")), true);
  assert.equal(existsSync(src), false);
  delete process.env.SHARK_SHORTS_STUDIO_DATA;
  delete process.env.SHORTS_STUDIO_DATA;
  const { dataDir } = await import("../src/lib/paths.ts");
  assert.equal(dataDir(), target);
});
