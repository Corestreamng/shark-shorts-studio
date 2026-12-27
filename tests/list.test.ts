import { test } from "node:test";
import assert from "node:assert/strict";
import { pageOf, videoState } from "../src/engine/list.ts";

const made = { hasScript: true, hasVideo: true, upToDate: true, posted: false, qaPassed: true };

test("a video has one plain state", () => {
  assert.equal(videoState(made, false), "ready");
  assert.equal(videoState(made, true), "making");
  assert.equal(videoState({ ...made, posted: true }, false), "posted");
  assert.equal(videoState({ ...made, hasVideo: false }, false), "draft");
  assert.equal(videoState({ ...made, posted: true, upToDate: false }, false), "stale");
  assert.equal(videoState({ ...made, qaPassed: false }, false), "fix");
});

test("the list comes a page at a time, searched and filtered before it is cut", () => {
  const all = Array.from({ length: 45 }, (_, i) => ({ slug: `v${String(i).padStart(2, "0")}`, topic: i % 2 ? "Cats" : "Tides", title: null, createdAt: `2026-01-${String(i + 1).padStart(2, "0")}`, state: i < 5 ? "stale" as const : "ready" as const }));
  const ask = (s: string) => pageOf(all, new URLSearchParams(s));
  const first = ask("page=1");
  assert.equal(first.items.length, 20);
  assert.equal(first.items[0].slug, "v44", "newest first");
  assert.deepEqual([first.total, first.all], [45, 45]);
  assert.equal(ask("page=3").items.length, 5);
  assert.equal(ask("page=99").page, 3, "past the end is the last page");
  assert.equal(ask("page=1&q=cats").total, 22);
  assert.equal(ask("page=1&state=fix").total, 5, "out of date counts as needing attention");
  assert.equal(ask("page=1&per=999").per, 50);
  assert.equal(ask("page=1&q=nothing").items.length, 0);
});
