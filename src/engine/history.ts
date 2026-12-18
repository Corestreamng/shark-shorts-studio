import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { readJson, writeJson } from "../lib/util.ts";
import { hashOf } from "./hash.ts";
import { validateScript } from "../pipeline/validate.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export interface Change { scene?: string; field: string; from: unknown; to: unknown }
export interface Revision { rev: number; at: string; reason: string; hash: string; script: Script }

/** Field-level diff between two scripts, keyed by scene id (not position). */
export function diffScripts(a: Script, b: Script): Change[] {
  const out: Change[] = [];
  for (const f of ["title", "hook", "cta", "styleBible"] as const)
    if ((a[f] ?? null) !== (b[f] ?? null)) out.push({ field: f, from: a[f] ?? null, to: b[f] ?? null });
  const la = new Map((a.locks ?? []).map(l => [l.id, l])), lb = new Map((b.locks ?? []).map(l => [l.id, l]));
  for (const [id, l] of lb) {
    const o = la.get(id);
    if (!o) out.push({ field: `lock ${l.label}`, from: null, to: l.phrase });
    else if (o.phrase !== l.phrase || o.label !== l.label) out.push({ field: `lock ${l.label}`, from: o.phrase, to: l.phrase });
  }
  for (const [id, l] of la) if (!lb.has(id)) out.push({ field: `lock ${l.label}`, from: l.phrase, to: null });
  const ca = new Map((a.cast ?? []).map(c => [c.id, c])), cb = new Map((b.cast ?? []).map(c => [c.id, c]));
  for (const [id, c] of cb) {
    const o = ca.get(id);
    if (!o) out.push({ field: `cast ${c.name}`, from: null, to: `${c.voice}${c.kokoroVoice ? ` · ${c.kokoroVoice}` : ""}` });
    else if (o.name !== c.name || o.voice !== c.voice || (o.kokoroVoice ?? "") !== (c.kokoroVoice ?? "") || (o.piperModel ?? "") !== (c.piperModel ?? "")) {
      out.push({ field: `cast ${c.name}`, from: `${o.name} (${o.voice}${o.kokoroVoice ? ` · ${o.kokoroVoice}` : ""})`, to: `${c.name} (${c.voice}${c.kokoroVoice ? ` · ${c.kokoroVoice}` : ""})` });
    }
  }
  for (const [id, c] of ca) if (!cb.has(id)) out.push({ field: `cast ${c.name}`, from: c.name, to: null });
  const ia = new Map(a.scenes.map(s => [s.id, s])), ib = new Map(b.scenes.map(s => [s.id, s]));
  for (const [id, sa] of ia) {
    const sb = ib.get(id);
    if (!sb) { out.push({ scene: id, field: "scene", from: "present", to: "removed" }); continue; }
    if (sa.narration !== sb.narration) out.push({ scene: id, field: "narration", from: sa.narration, to: sb.narration });
    if (JSON.stringify(sa.lines ?? null) !== JSON.stringify(sb.lines ?? null)) out.push({ scene: id, field: "lines", from: (sa.lines ?? []).map(l => `${l.speaker}: ${l.text}`).join(" / ") || null, to: (sb.lines ?? []).map(l => `${l.speaker}: ${l.text}`).join(" / ") || null });
    if ((sa.onScreen ?? null) !== (sb.onScreen ?? null)) out.push({ scene: id, field: "onScreen", from: sa.onScreen ?? null, to: sb.onScreen ?? null });
    if (sa.visual.prompt !== sb.visual.prompt) out.push({ scene: id, field: "visual.prompt", from: sa.visual.prompt, to: sb.visual.prompt });
    if ((sa.visual.uses ?? []).join() !== (sb.visual.uses ?? []).join()) out.push({ scene: id, field: "visual.uses", from: (sa.visual.uses ?? []).join(", ") || null, to: (sb.visual.uses ?? []).join(", ") || null });
    if ((sa.visual.motion ?? null) !== (sb.visual.motion ?? null)) out.push({ scene: id, field: "visual.motion", from: sa.visual.motion ?? null, to: sb.visual.motion ?? null });
  }
  for (const [id] of ib) if (!ia.has(id)) out.push({ scene: id, field: "scene", from: "absent", to: "added" });
  const oa = a.scenes.map(s => s.id).filter(id => ib.has(id)).join(), ob = b.scenes.map(s => s.id).filter(id => ia.has(id)).join();
  if (oa !== ob) out.push({ field: "scene order", from: oa, to: ob });
  return out;
}

const dir = (pr: Project) => pr.p("history");
export function listHistory(pr: Project): Omit<Revision, "script">[] {
  if (!existsSync(dir(pr))) return [];
  return readdirSync(dir(pr)).filter(f => f.endsWith(".json")).sort()
    .map(f => { const { script: _s, ...rest } = readJson<Revision>(`${dir(pr)}/${f}`); return rest; });
}
export function getRevision(pr: Project, rev: number): Revision {
  const f = `${dir(pr)}/${String(rev).padStart(4, "0")}.json`;
  if (!existsSync(f)) throw new Error(`No revision ${rev}`);
  return readJson<Revision>(f);
}

/**
 * The only way script.json changes. Validates, writes, snapshots. A no-op edit creates no revision.
 * Returns the field-level changes so callers can report exactly what moved.
 */
export function commitScript(pr: Project, next: unknown, reason: string): { script: Script; changes: Change[]; rev: number | null } {
  const script = validateScript(next);
  const path = pr.p("script.json");
  const prev = existsSync(path) ? readJson<Script>(path) : null;
  const changes = prev ? diffScripts(prev, script) : [];
  if (prev && changes.length === 0) return { script, changes, rev: null };
  mkdirSync(dir(pr), { recursive: true });
  const revs = listHistory(pr);
  // Preserve the very first version too, so "undo everything" is always possible.
  if (prev && revs.length === 0) writeJson(`${dir(pr)}/0001.json`, { rev: 1, at: new Date().toISOString(), reason: "original", hash: hashOf(prev), script: prev } satisfies Revision);
  const rev = (listHistory(pr).at(-1)?.rev ?? 0) + 1;
  writeJson(path, script);
  writeJson(`${dir(pr)}/${String(rev).padStart(4, "0")}.json`, { rev, at: new Date().toISOString(), reason, hash: hashOf(script), script } satisfies Revision);
  return { script, changes, rev };
}

export function restoreRevision(pr: Project, rev: number) {
  return commitScript(pr, getRevision(pr, rev).script, `restored revision ${rev}`);
}
export { writeFileSync };
