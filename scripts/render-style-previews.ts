/**
 * Build every style's preview (5 s, 24 fps, 480 wide) and pack them for the app.
 *
 *   node scripts/render-style-previews.ts [--out dist-previews] [--only blueprint,whiteboard] [--shard 1/5] [--budget-kb 250]
 *   node scripts/render-style-previews.ts --merge shards-dir [--out dist-previews]
 *
 * Output (in --out): <id>.mp4, <id>.webp (poster), manifest.json, style-previews.tar.xz, style-previews.json.
 * Fails (exit 1) if any preview is not 480 wide / 24 fps / 5 s, looks static or stutters, or is over its size budget.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { listArtStyles, validateCatalog } from "../src/styles.ts";
import { PREVIEW, PREVIEW_VERSION, checkPreview, createPreviewRenderContext, renderStylePreview, styleContentHash, type PreviewRenderContext } from "../src/engine/stylepreview.ts";
import { ROOT } from "../src/lib/util.ts";
import { ensureExplainerRepo } from "../src/explainer/repo.ts";

export interface ShardSpec { index: number; total: number; }

/** Parse a 1-based shard specifier like "2/5". */
export function parseShard(spec: string): ShardSpec {
  const m = /^(\d+)\/(\d+)$/.exec(spec.trim());
  if (!m) throw new Error(`Invalid --shard "${spec}" (expected i/n, e.g. 1/5)`);
  const index = Number(m[1]);
  const total = Number(m[2]);
  if (total < 1 || index < 1 || index > total) {
    throw new Error(`Out-of-range --shard "${spec}" (index must be 1..${total})`);
  }
  return { index, total };
}

/** Deterministically filter styles by --only and partition by --shard. */
export function selectShardStyles<T extends { id: string }>(
  styles: T[],
  opts: { only?: string[]; shard?: ShardSpec } = {},
): T[] {
  const filtered = styles.filter(x => !opts.only || opts.only.includes(x.id));
  if (!opts.shard) return filtered;
  const { index, total } = opts.shard;
  return filtered.filter((_, idx) => idx % total === index - 1);
}

const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

/** Merge shard subdirectories (each containing manifest.json + <id>.mp4/.webp) into `outDir`. */
export function mergeShardDirectories(shardsRoot: string, outDir: string): Record<string, any> {
  mkdirSync(outDir, { recursive: true });
  const merged: Record<string, any> = {};
  const entries = readdirSync(shardsRoot, { withFileTypes: true }).filter(d => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
  for (const dir of entries) {
    const sub = join(shardsRoot, dir.name);
    const mf = join(sub, "manifest.json");
    if (!existsSync(mf)) continue;
    const parsed = JSON.parse(readFileSync(mf, "utf8")) as { styles?: Record<string, any> };
    for (const [id, item] of Object.entries(parsed.styles ?? {})) {
      const mp4 = join(sub, item.mp4);
      const poster = join(sub, item.poster);
      if (!existsSync(mp4) || !existsSync(poster)) {
        throw new Error(`Shard "${dir.name}" is missing preview files for "${id}"`);
      }
      copyFileSync(mp4, join(outDir, item.mp4));
      copyFileSync(poster, join(outDir, item.poster));
      merged[id] = item;
    }
  }
  return merged;
}

function packArchive(out: string, manifest: Record<string, any>, expectedCount?: number): { archive: string; bytes: number; count: number } {
  const ordered: Record<string, any> = {};
  for (const id of Object.keys(manifest).sort()) ordered[id] = manifest[id];
  writeFileSync(join(out, "manifest.json"), JSON.stringify({ version: PREVIEW_VERSION, spec: PREVIEW, styles: ordered }, null, 2) + "\n");
  // One archive, as small as xz can make it. The app downloads this once and verifies it against the index below.
  const files = Object.values(ordered as Record<string, { mp4: string; poster: string }>).flatMap(m => [m.mp4, m.poster]).concat("manifest.json");
  const archive = join(out, "style-previews.tar.xz");
  const tar = spawnSync("tar", ["-C", out, "-cJf", archive, ...files], { env: { ...process.env, XZ_OPT: "-9e" }, stdio: "inherit" });
  if (tar.status !== 0) { console.error("could not make the archive"); process.exit(1); }
  const bytes = statSync(archive).size;
  const count = Object.keys(ordered).length;
  if (expectedCount !== undefined && count !== expectedCount) {
    console.error(`✗ expected ${expectedCount} previews in archive, got ${count}`);
    process.exit(1);
  }
  writeFileSync(join(out, "style-previews.json"), JSON.stringify({ version: PREVIEW_VERSION, file: "style-previews.tar.xz", sha256: sha(archive), bytes, styles: count, spec: PREVIEW }, null, 2) + "\n");
  return { archive, bytes, count };
}

async function main() {
  const arg = (n: string, d?: string) => { const i = process.argv.indexOf(n); return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : d; };
  const out = resolve(arg("--out", "dist-previews")!);
  const mergeDir = arg("--merge");
  const only = arg("--only")?.split(",").filter(Boolean);
  const shardArg = arg("--shard");
  const shard = shardArg ? parseShard(shardArg) : undefined;
  const budget = Number(arg("--budget-kb", "1200")) * 1024;
  const workers = Math.max(1, Math.min(4, Number(arg("--workers", "2")) || 2));
  const cacheDirArg = arg("--cache");
  const cacheDir = cacheDirArg ? resolve(cacheDirArg) : undefined;
  const installPosters = process.argv.includes("--sync-posters");

  await ensureExplainerRepo();
  const problems = validateCatalog();
  if (problems.length) { console.error(problems.map(p => `✗ ${p}`).join("\n")); process.exit(1); }

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  if (mergeDir) {
    const manifest = mergeShardDirectories(resolve(mergeDir), out);
    const totalClips = Object.values(manifest).reduce((sum, m: any) => sum + Number(m.bytes ?? 0), 0);
    const expected = only ? only.length : listArtStyles().length;
    const { bytes, count } = packArchive(out, manifest, expected);
    console.log(`\nMerged ${count} previews, clips ${(totalClips / 1024).toFixed(0)} KB, archive ${(bytes / 1024).toFixed(0)} KB`);
    return;
  }

  const targets = selectShardStyles(listArtStyles(), { only, shard });
  const manifest: Record<string, any> = {};
  const failures: string[] = [];
  let total = 0;

  if (shard) console.log(`Shard ${shard.index}/${shard.total}: checking ${targets.length} style(s)`);
  const cachedManifest: Record<string, any> = (() => {
    if (!cacheDir) return {};
    const mf = join(cacheDir, "manifest.json");
    if (!existsSync(mf)) return {};
    try { return (JSON.parse(readFileSync(mf, "utf8")).styles ?? {}) as Record<string, any>; } catch { return {}; }
  })();
  const toRender: typeof targets = [];
  const postersDest = join(ROOT, "app", "assets", "styles");
  if (installPosters) mkdirSync(postersDest, { recursive: true });
  let cacheHits = 0;
  for (const s of targets) {
    const hash = styleContentHash(s);
    const cached = cachedManifest[s.id];
    const cMp4 = cacheDir && cached?.mp4 ? join(cacheDir, cached.mp4) : "";
    const cPoster = cacheDir && cached?.poster ? join(cacheDir, cached.poster) : "";
    if (cached && cached.contentHash === hash && cMp4 && existsSync(cMp4) && cPoster && existsSync(cPoster)) {
      copyFileSync(cMp4, join(out, `${s.id}.mp4`));
      copyFileSync(cPoster, join(out, `${s.id}.webp`));
      if (installPosters) copyFileSync(cPoster, join(postersDest, `${s.id}.webp`));
      manifest[s.id] = { ...cached, mp4: `${s.id}.mp4`, poster: `${s.id}.webp`, contentHash: hash };
      total += Number(cached.bytes ?? statSync(join(out, `${s.id}.mp4`)).size);
      cacheHits++;
      console.log(`↺ ${s.id.padEnd(28)} cached`);
    } else {
      toRender.push(s);
    }
  }
  if (cacheHits) console.log(`Reused ${cacheHits}/${targets.length} cached preview(s); rendering ${toRender.length}.`);
  const needsBrowser = toRender.length > 0;

  let cursor = 0;
  const workerCount = needsBrowser ? Math.min(workers, Math.max(1, toRender.length)) : 1;
  const worker = async () => {
    const ctx: PreviewRenderContext | undefined = needsBrowser ? await createPreviewRenderContext() : undefined;
    try {
      while (cursor < toRender.length) {
        const s = toRender[cursor++];
        const t0 = Date.now();
        try {
          const r = await renderStylePreview(s.id, out, () => {}, ctx);
          const c = checkPreview(r.mp4, { maxBytes: budget });
          total += c.metrics.bytes;
          if (installPosters) copyFileSync(r.poster, join(postersDest, `${s.id}.webp`));
          if (cacheDir) {
            mkdirSync(cacheDir, { recursive: true });
            copyFileSync(r.mp4, join(cacheDir, `${s.id}.mp4`));
            copyFileSync(r.poster, join(cacheDir, `${s.id}.webp`));
          }
          manifest[s.id] = { mp4: `${s.id}.mp4`, poster: `${s.id}.webp`, bytes: c.metrics.bytes, posterBytes: statSync(r.poster).size, sha256: sha(r.mp4), contentHash: r.contentHash, metrics: c.metrics };
          console.log(`${c.ok ? "✓" : "✗"} ${s.id.padEnd(28)} ${(c.metrics.bytes / 1024).toFixed(0).padStart(4)} KB  motion ${c.metrics.motion}  longest hold ${(c.metrics.longestHold / PREVIEW.fps).toFixed(2)}s  (${((Date.now() - t0) / 1000).toFixed(0)}s)${c.ok ? "" : "  → " + c.problems.join("; ")}`);
          if (!c.ok) failures.push(`${s.id}: ${c.problems.join("; ")}`);
        } catch (e: any) {
          console.log(`✗ ${s.id}: ${e.message}`);
          failures.push(`${s.id}: ${e.message}`);
        }
      }
    } finally {
      if (ctx) await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  if (cacheDir) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(join(cacheDir, "manifest.json"), JSON.stringify({ version: PREVIEW_VERSION, spec: PREVIEW, styles: { ...cachedManifest, ...manifest } }, null, 2) + "\n");
  }
  rmSync(join(out, "_work"), { recursive: true, force: true });

  if (shard) {
    writeFileSync(join(out, "manifest.json"), JSON.stringify({ version: PREVIEW_VERSION, spec: PREVIEW, shard, styles: manifest }, null, 2) + "\n");
    console.log(`\nShard ${shard.index}/${shard.total}: ${Object.keys(manifest).length} previews, clips ${(total / 1024).toFixed(0)} KB`);
  } else {
    const { bytes, count } = packArchive(out, manifest);
    console.log(`\n${count} previews, clips ${(total / 1024).toFixed(0)} KB, archive ${(bytes / 1024).toFixed(0)} KB`);
  }

  if (failures.length) { console.error(`\n${failures.length} preview(s) failed:\n${failures.map(f => `  ✗ ${f}`).join("\n")}`); process.exit(1); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
