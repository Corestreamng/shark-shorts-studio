/** Creating projects and changing their art/drama style — shared by the CLI and the API so both validate identically. */
import { copyFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, ensureDir, readJson, slugify, writeJson, WORK } from "../lib/util.ts";
import { loadConfig, loadFormat, type Brief } from "../project.ts";
import { cleanStyleOptions, loadArtStyle, loadDramaStyle, usesDramaStyle, type StyleOptions } from "../styles.ts";
import { cleanPresenter, listPresenters } from "../pipeline/presenters.ts";
import type { NewVideoDefaults, ConversationCharacter, ConversationOptions, FormatId, NarrativeMode, VisualEngine } from "../types.ts";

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

/** Sanitize conversation/character options; keeps `addressByName` and `characterDepth` ON by default unless explicitly disabled. */
export function cleanConversation(raw: unknown): ConversationOptions | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const addressByName = o.addressByName === false ? false : true;
  const characterDepth = o.characterDepth === false ? false : true;
  const presetId = typeof o.presetId === "string" && /^[a-z0-9-]{1,64}$/.test(o.presetId.trim()) ? o.presetId.trim() : undefined;
  const dynamicTone = typeof o.dynamicTone === "string" ? o.dynamicTone.trim().slice(0, 64) : undefined;
  const chars: ConversationCharacter[] = [];
  if (Array.isArray(o.characters)) {
    for (const item of o.characters.slice(0, 8)) {
      if (!item || typeof item !== "object") continue;
      const c = item as Record<string, unknown>;
      const name = String(c.name ?? "").trim().slice(0, 40);
      if (!name) continue;
      const persona = typeof c.persona === "string" ? c.persona.trim().slice(0, 160) : "";
      const role = c.role === "male" || c.role === "female" || c.role === "narrator" ? c.role : undefined;
      const kokoroVoice = typeof c.kokoroVoice === "string" && /^[\w.+/-]{1,64}$/.test(c.kokoroVoice.trim()) ? c.kokoroVoice.trim() : undefined;
      chars.push({ name, ...(persona ? { persona } : {}), ...(role ? { role } : {}), ...(kokoroVoice ? { kokoroVoice } : {}) });
    }
  }
  return {
    addressByName,
    characterDepth,
    ...(presetId ? { presetId } : {}),
    ...(dynamicTone ? { dynamicTone } : {}),
    ...(chars.length ? { characters: chars } : {}),
  };
}

const text = (v: unknown, max: number) => String(v ?? "").replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** What each new video starts with, checked. An empty value removes that default. */
export function cleanNewVideo(raw: unknown, base: NewVideoDefaults = {}): NewVideoDefaults {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const out: NewVideoDefaults = { ...base };
  if ("style" in o) {
    delete out.style;
    if (o.style) { try { out.style = loadArtStyle(String(o.style)).id; } catch { throw new Error("Choose one of the looks shown."); } }
  }
  if ("durationSeconds" in o) {
    const n = Number(o.durationSeconds);
    if (o.durationSeconds && Number.isFinite(n)) out.durationSeconds = Math.max(10, Math.min(300, Math.round(n))); else delete out.durationSeconds;
  }
  if ("kokoroVoice" in o) { if (typeof o.kokoroVoice === "string" && VOICE_NAME.test(o.kokoroVoice)) out.kokoroVoice = o.kokoroVoice; else delete out.kokoroVoice; }
  if ("voiceSpeed" in o) { const v = cleanSpeed(o.voiceSpeed); if (v) out.voiceSpeed = v; else delete out.voiceSpeed; }
  if ("presenter" in o) {
    const id = o.presenter?.id;
    if (o.presenter === "none" || id === "none") out.presenter = "none";
    else if (id && listPresenters().some(p => p.id === id)) { const c = cleanPresenter(o.presenter); out.presenter = { id: c.id, ...(c.side ? { side: c.side } : {}), ...(c.frequency ? { frequency: c.frequency } : {}) }; }
    else delete out.presenter;
  }
  if (o.channel && typeof o.channel === "object") {
    const handle = text(o.channel.handle ?? out.channel?.handle, 40).replace(/\s/g, "").replace(/^@*/, "");
    const c = { name: text(o.channel.name ?? out.channel?.name, 60), handle: handle && `@${handle}`, niche: text(o.channel.niche ?? out.channel?.niche, 80) };
    const kept = Object.fromEntries(Object.entries(c).filter(([, v]) => v));
    if (Object.keys(kept).length) out.channel = kept; else delete out.channel;
  }
  return out;
}

const VOICE_NAME = /^[\w.+:,/-]{1,128}$/;
const cleanSpeed = (v: unknown) => { const n = Number(v); return v && Number.isFinite(n) && n !== 1 ? Math.round(Math.max(0.7, Math.min(1.4, n)) * 100) / 100 : undefined; };

/** The saved defaults that this new video does not decide itself. */
function startWith(format: FormatId, d: NewVideoDefaults, chosenStyle?: string): Partial<Brief> & { presenter?: unknown } {
  let style: string | undefined;
  if (!chosenStyle && d.style) { try { checkStyles(format, d.style); style = d.style; } catch { /* a look for another kind of video */ } }
  const most = Number(process.env.STUDIO_MAX_SECONDS) || Infinity;
  return {
    ...(style ? { style } : {}),
    // Without a choice, a length the plan covers.
    ...(d.durationSeconds ? { durationSeconds: Math.min(d.durationSeconds, most) } : most < 90 ? { durationSeconds: most - 10 } : {}),
    ...(d.kokoroVoice ? { kokoroVoice: d.kokoroVoice } : {}),
    ...(d.voiceSpeed ? { voiceSpeed: d.voiceSpeed } : {}),
    ...(d.presenter ? { presenter: d.presenter } : {}),
    ...(d.channel ? { channel: d.channel } : {}),
  };
}

export function createProject(b: { format: FormatId; topic: string; notes?: string; style?: string; styleOptions?: StyleOptions; dramaStyle?: string; durationSeconds?: number; narrativeMode?: NarrativeMode; visualEngine?: VisualEngine; skipAutoReview?: boolean; assetsDir?: string; docsDir?: string; conversation?: ConversationOptions }): string {
  const topic = String(b.topic ?? "").trim();
  if (!topic || topic.length > 200) throw new Error("Give a topic (up to 200 characters).");
  loadFormat(b.format);
  checkStyles(b.format, b.style || undefined, b.dramaStyle || undefined);
  const assetsDir = cleanFolder(b.assetsDir);
  const docsDir = cleanFolder(b.docsDir);
  const opts = cleanStyleOptions(b.styleOptions);
  const conv = cleanConversation(b.conversation);
  const durRaw = b.durationSeconds != null ? Number(b.durationSeconds) : NaN;
  const durationSeconds = Number.isFinite(durRaw) ? Math.max(10, Math.min(300, Math.round(durRaw))) : undefined;
  const narrativeMode: NarrativeMode | undefined = b.narrativeMode === "teaching" || b.narrativeMode === "documentary" || b.narrativeMode === "story" ? b.narrativeMode : undefined;
  const visualEngine: VisualEngine | undefined = b.visualEngine === "auto" || b.visualEngine === "scenes" || b.visualEngine === "film" ? b.visualEngine : undefined;
  const skipAutoReview = b.skipAutoReview === true ? true : undefined;
  const base = `${new Date().toISOString().slice(0, 10)}-${slugify(topic)}`;
  let slug = base, n = 2;
  while (existsSync(join(WORK, "projects", slug))) slug = `${base}-${n++}`;
  const start = startWith(b.format, loadConfig().newVideo ?? {}, b.style);
  ensureDir(join(WORK, "projects", slug));
  const brief: Brief = {
    ...start,
    format: b.format, topic,
    notes: b.notes ? String(b.notes).slice(0, 1000) : undefined,
    style: b.style || start.style,
    ...(Object.keys(opts).length ? { styleOptions: opts } : {}),
    dramaStyle: b.dramaStyle || undefined,
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(narrativeMode ? { narrativeMode } : {}),
    ...(visualEngine && visualEngine !== "auto" ? { visualEngine } : {}),
    ...(skipAutoReview ? { skipAutoReview } : {}),
    ...(assetsDir ? { assetsDir } : {}), ...(docsDir ? { docsDir } : {}),
    ...(conv ? { conversation: conv } : {}),
    createdAt: new Date().toISOString(),
  };
  writeJson(join(WORK, "projects", slug, "brief.json"), brief);
  return slug;
}

/** Update narrative harness preferences (mode, visual engine, auto-review skip) on an existing project brief. */
export function setHarnessOptions(slug: string, o: { narrativeMode?: NarrativeMode | null; visualEngine?: VisualEngine | null; skipAutoReview?: boolean | null }) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (o.narrativeMode !== undefined) {
    if (o.narrativeMode === "teaching" || o.narrativeMode === "documentary" || o.narrativeMode === "story") next.narrativeMode = o.narrativeMode;
    else delete next.narrativeMode;
  }
  if (o.visualEngine !== undefined) {
    if (o.visualEngine === "scenes" || o.visualEngine === "film") next.visualEngine = o.visualEngine;
    else delete next.visualEngine;
  }
  if (o.skipAutoReview !== undefined) {
    if (o.skipAutoReview === true) next.skipAutoReview = true;
    else delete next.skipAutoReview;
  }
  writeJson(p, next);
  return next;
}

/** Update a project's topic, notes, and/or format on its brief without creating a new project. */
export function setBriefDetails(slug: string, o: { topic?: string; notes?: string | null; format?: string; style?: string | null; dramaStyle?: string | null }) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (o.topic !== undefined) {
    const t = String(o.topic).trim();
    if (!t) throw new Error("Title or topic cannot be empty.");
    next.topic = t.slice(0, 200);
  }
  if (o.notes !== undefined) {
    const n = o.notes == null ? "" : String(o.notes).trim();
    if (n) next.notes = n.slice(0, 1000);
    else delete next.notes;
  }
  if (o.format !== undefined && o.format !== b.format) {
    next.format = String(o.format) as FormatId;
    // Check against the styles arriving in the same save, not the ones being replaced.
    if (o.style !== undefined) next.style = o.style || undefined;
    if (o.dramaStyle !== undefined) next.dramaStyle = o.dramaStyle || undefined;
    checkStyles(next.format, next.style, next.dramaStyle);
  }
  writeJson(p, next);
  return next;
}

/** Update target video length (in seconds) stored on the project brief. */
export function setDuration(slug: string, durationSeconds: number | null) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (durationSeconds == null || !Number.isFinite(durationSeconds)) delete next.durationSeconds;
  else next.durationSeconds = Math.max(10, Math.min(300, Math.round(durationSeconds)));
  writeJson(p, next);
  return next;
}

/** Update preferred render quality stored on the project brief (invalidates the render node when changed). */
export function setRenderQuality(slug: string, quality: "draft" | "looks" | "delivery" | null) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (!quality || quality === "looks") delete next.renderQuality;
  else next.renderQuality = quality;
  writeJson(p, next);
  return next;
}

/** Choose the narrator for this video only, or go back to the studio default with null. */
export function setNarrator(slug: string, voice: string | null, speed?: number | null) {
  const p = join(WORK, "projects", slug, "brief.json");
  const next = { ...readJson<Brief>(p) };
  if (speed !== undefined) { const v = cleanSpeed(speed); if (v) next.voiceSpeed = v; else delete next.voiceSpeed; }
  if (voice && VOICE_NAME.test(voice)) next.kokoroVoice = voice;
  else if (voice) throw new Error("That is not a voice name.");
  else delete next.kokoroVoice;
  writeJson(p, next);
  return next;
}

/** Update conversation/character writing preferences stored on the project brief. */
export function setConversation(slug: string, conversation: ConversationOptions | null) {
  const p = join(WORK, "projects", slug, "brief.json");
  const b = readJson<Brief>(p);
  const next = { ...b };
  if (conversation === null) delete next.conversation;
  else {
    const cleaned = cleanConversation(conversation);
    if (cleaned) next.conversation = cleaned;
    else delete next.conversation;
  }
  writeJson(p, next);
  return next;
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

/**
 * Duplicate a project's brief and script into a new slug with a different art style, so the exact same full video can be
 * built and rendered reproducibly across styles via the pipeline (`run` / `build`).
 */
export function cloneProject(srcSlug: string, o: { slug?: string; style?: string; dramaStyle?: string; styleOptions?: StyleOptions; resetOptions?: boolean } = {}): string {
  const srcDir = join(WORK, "projects", srcSlug);
  const briefPath = join(srcDir, "brief.json");
  if (!existsSync(briefPath)) throw new Error(`No project "${srcSlug}" to clone.`);
  const b = readJson<Brief & { presenter?: unknown }>(briefPath);
  const nextStyle = o.style !== undefined ? (o.style || undefined) : b.style;
  const nextDrama = o.dramaStyle !== undefined ? (o.dramaStyle || undefined) : b.dramaStyle;
  checkStyles(b.format, nextStyle, nextDrama);
  const opts = o.resetOptions ? {} : cleanStyleOptions({ ...(b.styleOptions ?? {}), ...(o.styleOptions ?? {}) });
  const base = o.slug ? slugify(o.slug) : `${srcSlug}-${slugify(nextStyle ?? "default")}`;
  let slug = base, n = 2;
  while (existsSync(join(WORK, "projects", slug))) slug = `${base}-${n++}`;
  const destDir = join(WORK, "projects", slug);
  ensureDir(destDir);
  const nextBrief: Brief & { presenter?: unknown } = {
    ...b,
    style: nextStyle,
    dramaStyle: nextDrama,
    createdAt: new Date().toISOString(),
  };
  if (Object.keys(opts).length) nextBrief.styleOptions = opts; else delete nextBrief.styleOptions;
  writeJson(join(destDir, "brief.json"), nextBrief);
  const srcScript = join(srcDir, "script.json");
  if (existsSync(srcScript)) copyFileSync(srcScript, join(destDir, "script.json"));
  return slug;
}
