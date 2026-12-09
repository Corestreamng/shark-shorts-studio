/** Creating projects and changing their art/drama style — shared by the CLI and the API so both validate identically. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ensureDir, readJson, slugify, writeJson, WORK } from "../lib/util.ts";
import { loadFormat, type Brief } from "../project.ts";
import { loadArtStyle, loadDramaStyle, usesDramaStyle } from "../styles.ts";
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

export function createProject(b: { format: FormatId; topic: string; notes?: string; style?: string; dramaStyle?: string }): string {
  const topic = String(b.topic ?? "").trim();
  if (!topic || topic.length > 200) throw new Error("Give a topic (up to 200 characters).");
  loadFormat(b.format);
  checkStyles(b.format, b.style || undefined, b.dramaStyle || undefined);
  const base = `${new Date().toISOString().slice(0, 10)}-${slugify(topic)}`;
  let slug = base, n = 2;
  while (existsSync(join(WORK, "projects", slug))) slug = `${base}-${n++}`;
  ensureDir(join(WORK, "projects", slug));
  const brief: Brief = { format: b.format, topic, notes: b.notes ? String(b.notes).slice(0, 1000) : undefined, style: b.style || undefined, dramaStyle: b.dramaStyle || undefined, createdAt: new Date().toISOString() };
  writeJson(join(WORK, "projects", slug, "brief.json"), brief);
  return slug;
}

/** Change a project's art and/or drama style. Pictures and layout are re-planned through the dependency graph. */
export function setStyles(slug: string, o: { style?: string | null; dramaStyle?: string | null }) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (o.style !== undefined) next.style = o.style || undefined;
  if (o.dramaStyle !== undefined) next.dramaStyle = o.dramaStyle || undefined;
  checkStyles(b.format, next.style, next.dramaStyle);
  writeJson(p, next);
  return next;
}
