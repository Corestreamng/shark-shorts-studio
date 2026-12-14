/** Creating projects and changing their art/drama style — shared by the CLI and the API so both validate identically. */
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, ensureDir, readJson, slugify, writeJson, WORK } from "../lib/util.ts";
import { loadFormat, type Brief } from "../project.ts";
import { cleanStyleOptions, loadArtStyle, loadDramaStyle, usesDramaStyle, type StyleOptions } from "../styles.ts";
import type { FormatId } from "../types.ts";

export function checkStyles(format: FormatId, style?: string, dramaStyle?: string) {
  if (style) {
    const s = loadArtStyle(style);
    if (!s.formats.includes(format)) throw new Error(`Art style "${s.label}" isn't made for ${loadFormat(format).label}. It works with: ${s.formats.join(", ")}`);
  }
  if (dramaStyle) {
    if (!usesDramaStyle(format)) throw new Error(`Drama styles apply to stories and dramas, not ${loadFormat(format).label}.`);
    loadDramaStyle(dramaStyle);
  }
}

function cleanFolder(dir?: string | null): string | undefined {
  const s = dir?.trim();
  if (!s) return undefined;
  const full = resolve(s);
  if (!existsSync(full) || !statSync(full).isDirectory()) throw new Error(`Folder does not exist: ${s}`);
  return full;
}

export function createProject(b: { format: FormatId; topic: string; notes?: string; style?: string; styleOptions?: StyleOptions; dramaStyle?: string; assetsDir?: string; docsDir?: string }): string {
  const topic = String(b.topic ?? "").trim();
  if (!topic || topic.length > 200) throw new Error("Give a topic (up to 200 characters).");
  loadFormat(b.format);
  checkStyles(b.format, b.style || undefined, b.dramaStyle || undefined);
  const assetsDir = cleanFolder(b.assetsDir);
  const docsDir = cleanFolder(b.docsDir);
  const opts = cleanStyleOptions(b.styleOptions);
  const base = `${new Date().toISOString().slice(0, 10)}-${slugify(topic)}`;
  let slug = base, n = 2;
  while (existsSync(join(WORK, "projects", slug))) slug = `${base}-${n++}`;
  ensureDir(join(WORK, "projects", slug));
  const brief: Brief = {
    format: b.format, topic,
    notes: b.notes ? String(b.notes).slice(0, 1000) : undefined,
    style: b.style || undefined,
    ...(Object.keys(opts).length ? { styleOptions: opts } : {}),
    dramaStyle: b.dramaStyle || undefined,
    ...(assetsDir ? { assetsDir } : {}), ...(docsDir ? { docsDir } : {}),
    createdAt: new Date().toISOString(),
  };
  writeJson(join(WORK, "projects", slug, "brief.json"), brief);
  return slug;
}

/** Set or clear a project's source media folder and optional markdown guides folder. */
export function setMediaFolders(slug: string, o: { assetsDir?: string | null; docsDir?: string | null }) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (o.assetsDir !== undefined) next.assetsDir = cleanFolder(o.assetsDir);
  if (o.docsDir !== undefined) next.docsDir = cleanFolder(o.docsDir);
  writeJson(p, next);
  return next;
}

/** Change a project's art/drama style and/or customizations. Pictures and layout are re-planned through the dependency graph. */
export function setStyles(slug: string, o: { style?: string | null; dramaStyle?: string | null; styleOptions?: StyleOptions | null }) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (o.style !== undefined) next.style = o.style || undefined;
  if (o.dramaStyle !== undefined) next.dramaStyle = o.dramaStyle || undefined;
  if (o.styleOptions === null) delete next.styleOptions;
  else if (o.styleOptions !== undefined) {
    const merged = cleanStyleOptions({ ...(b.styleOptions ?? {}), ...o.styleOptions });
    if (Object.keys(merged).length) next.styleOptions = merged;
    else delete next.styleOptions;
  }
  checkStyles(b.format, next.style, next.dramaStyle);
  writeJson(p, next);
  return next;
}
