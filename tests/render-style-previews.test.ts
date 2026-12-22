import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { listArtStyles } from "../src/styles.ts";
import { mergeShardDirectories, parseShard, selectShardStyles } from "../scripts/render-style-previews.ts";

test("parseShard parses valid i/n specs and rejects invalid ones", () => {
  assert.deepEqual(parseShard("1/5"), { index: 1, total: 5 });
  assert.deepEqual(parseShard(" 5/5 "), { index: 5, total: 5 });
  assert.throws(() => parseShard("0/5"), /Out-of-range/);
  assert.throws(() => parseShard("6/5"), /Out-of-range/);
  assert.throws(() => parseShard("bad"), /Invalid --shard/);
});

test("selectShardStyles partitions all 244 catalog styles disjointly", () => {
  const all = listArtStyles();
  const seen = new Set<string>();
  const counts: number[] = [];
  for (let i = 1; i <= 10; i++) {
    const part = selectShardStyles(all, { shard: { index: i, total: 10 } });
    counts.push(part.length);
    for (const s of part) {
      assert.equal(seen.has(s.id), false, `duplicate ${s.id} in shard ${i}`);
      seen.add(s.id);
    }
  }
  assert.deepEqual(counts, [25, 25, 25, 25, 24, 24, 24, 24, 24, 24]);
  assert.equal(seen.size, 244);
});

test("mergeShardDirectories combines shard manifests and media files", () => {
  const work = mkdtempSync(join(tmpdir(), "sss-shard-"));
  try {
    const s1 = join(work, "shards", "shard-1");
    const s2 = join(work, "shards", "shard-2");
    const out = join(work, "out");
    mkdirSync(s1, { recursive: true });
    mkdirSync(s2, { recursive: true });
    writeFileSync(join(s1, "a.mp4"), "mp4-a");
    writeFileSync(join(s1, "a.webp"), "webp-a");
    writeFileSync(join(s1, "manifest.json"), JSON.stringify({ styles: { a: { mp4: "a.mp4", poster: "a.webp", bytes: 5 } } }));
    writeFileSync(join(s2, "b.mp4"), "mp4-b");
    writeFileSync(join(s2, "b.webp"), "webp-b");
    writeFileSync(join(s2, "manifest.json"), JSON.stringify({ styles: { b: { mp4: "b.mp4", poster: "b.webp", bytes: 5 } } }));

    const merged = mergeShardDirectories(join(work, "shards"), out);
    assert.deepEqual(Object.keys(merged).sort(), ["a", "b"]);
    assert.equal(readFileSync(join(out, "a.mp4"), "utf8"), "mp4-a");
    assert.equal(readFileSync(join(out, "b.webp"), "utf8"), "webp-b");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
