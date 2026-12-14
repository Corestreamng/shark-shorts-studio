/**
 * Build every style's preview (5 s, 24 fps, 480 wide) and pack them for the app.
 *
 *   node scripts/render-style-previews.ts [--out dist-previews] [--only blueprint,whiteboard] [--budget-kb 250]
 *
 * Output (in --out): <id>.mp4, <id>.webp (poster), manifest.json, style-previews.tar.xz, style-previews.json.
 * Fails (exit 1) if any preview is not 480 wide / 24 fps / 5 s, looks static or stutters, or is over its size budget.
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { listArtStyles, validateCatalog } from "../src/styles.ts";
import { PREVIEW, PREVIEW_VERSION, checkPreview, renderStylePreview } from "../src/engine/stylepreview.ts";

const arg = (n: string, d?: string) => { const i = process.argv.indexOf(n); return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : d; };
const out = resolve(arg("--out", "dist-previews")!);
const only = arg("--only")?.split(",").filter(Boolean);
const budget = Number(arg("--budget-kb", "250")) * 1024;

const problems = validateCatalog();
if (problems.length) { console.error(problems.map(p => `✗ ${p}`).join("\n")); process.exit(1); }

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

const manifest: Record<string, unknown> = {};
const failures: string[] = [];
let total = 0;
for (const s of listArtStyles().filter(x => !only || only.includes(x.id))) {
  const t0 = Date.now();
  try {
    const r = await renderStylePreview(s.id, out, () => {});
    const c = checkPreview(r.mp4, { maxBytes: budget });
    total += c.metrics.bytes;
    manifest[s.id] = { mp4: `${s.id}.mp4`, poster: `${s.id}.webp`, bytes: c.metrics.bytes, posterBytes: statSync(r.poster).size, sha256: sha(r.mp4), contentHash: r.contentHash, metrics: c.metrics };
    console.log(`${c.ok ? "✓" : "✗"} ${s.id.padEnd(16)} ${(c.metrics.bytes / 1024).toFixed(0).padStart(4)} KB  motion ${c.metrics.motion}  longest hold ${(c.metrics.longestHold / PREVIEW.fps).toFixed(2)}s  (${((Date.now() - t0) / 1000).toFixed(0)}s)${c.ok ? "" : "  → " + c.problems.join("; ")}`);
    if (!c.ok) failures.push(`${s.id}: ${c.problems.join("; ")}`);
  } catch (e: any) {
    console.log(`✗ ${s.id}: ${e.message}`);
    failures.push(`${s.id}: ${e.message}`);
  }
}
rmSync(join(out, "_work"), { recursive: true, force: true });

writeFileSync(join(out, "manifest.json"), JSON.stringify({ version: PREVIEW_VERSION, spec: PREVIEW, styles: manifest }, null, 2) + "\n");
// One archive, as small as xz can make it. The app downloads this once and verifies it against the index below.
const files = Object.values(manifest as Record<string, { mp4: string; poster: string }>).flatMap(m => [m.mp4, m.poster]).concat("manifest.json");
const tar = spawnSync("tar", ["-C", out, "-cJf", join(out, "style-previews.tar.xz"), ...files], { env: { ...process.env, XZ_OPT: "-9e" }, stdio: "inherit" });
if (tar.status !== 0) { console.error("could not make the archive"); process.exit(1); }
const archive = join(out, "style-previews.tar.xz");
writeFileSync(join(out, "style-previews.json"), JSON.stringify({ version: PREVIEW_VERSION, file: "style-previews.tar.xz", sha256: sha(archive), bytes: statSync(archive).size, styles: Object.keys(manifest).length, spec: PREVIEW }, null, 2) + "\n");
console.log(`\n${Object.keys(manifest).length} previews, clips ${(total / 1024).toFixed(0)} KB, archive ${(statSync(archive).size / 1024).toFixed(0)} KB`);
if (failures.length) { console.error(`\n${failures.length} preview(s) failed:\n${failures.map(f => `  ✗ ${f}`).join("\n")}`); process.exit(1); }
