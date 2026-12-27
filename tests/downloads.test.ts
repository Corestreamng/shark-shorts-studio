import { test } from "node:test";
import assert from "node:assert/strict";
import { signPath, validSignature } from "../src/lib/signed.ts";
import { writeZip } from "../src/engine/downloads.ts";

const token = "a-long-enough-test-token";
const soon = () => Math.floor(Date.now() / 1000) + 3600;

test("a signed link opens one path only, until it expires", () => {
  const s = signPath(token, "/api/projects/x/video", soon());
  assert.ok(validSignature(token, "/api/projects/x/video", s));
  assert.ok(!validSignature(token, "/api/projects/y/video", s), "other file");
  assert.ok(!validSignature("another-token-altogether", "/api/projects/x/video", s), "other studio");
  assert.ok(!validSignature(token, "/api/projects/x/video", signPath(token, "/api/projects/x/video", 1)), "expired");
  assert.ok(!validSignature(token, "/api/projects/x/video", signPath(token, "/api/projects/x/video", soon() + 10 * 86400)), "too long-lived");
  assert.ok(!validSignature(token, "/api/projects/x/video", null));
  assert.ok(!validSignature(token, "/api/projects/x/video", "abc.def"));
});

test("the zip lists every file with its size", () => {
  const chunks: Buffer[] = [];
  writeZip([{ name: "a.txt", data: () => Buffer.from("hello") }, { name: "pictures/b.png", data: () => Buffer.from([1, 2, 3]) }], c => chunks.push(c));
  const zip = Buffer.concat(chunks);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const end = zip.subarray(zip.length - 22);
  assert.equal(end.readUInt32LE(0), 0x06054b50);
  assert.equal(end.readUInt16LE(10), 2);
});
