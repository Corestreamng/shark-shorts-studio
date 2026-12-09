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
const { kokoroLangOf, resourcesView, moveDataDir, KOKORO_PACKS } = await import("../src/resources.ts");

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
  assert.deepEqual(ids, ["kokoro-model", "kokoro-voices", "piper", "piper-voices", "browser", "tools"]);
  assert.ok(KOKORO_PACKS.some(p => p.id === "es" && !p.base));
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
