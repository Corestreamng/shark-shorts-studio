/**
 * The pipeline as a content-addressed dependency graph.
 *
 *   script ─┬─ voice:<scene> ─ mix ─┐
 *           ├─ visual:<scene> ──────┼─ compose ─ render ─ qa
 *           └─ meta
 *
 * Every node records the hash of each named input when it was built. A node is stale when any input differs now,
 * or when anything upstream is stale. `plan()` returns that status plus a human-readable reason and the root edits
 * that caused it (the "backtrace").
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { paceOf } from "../pipeline/pace.ts";
import { beatsFor, presenterBrief, presenterKey } from "../pipeline/presenters.ts";
import { loadDirection } from "../pipeline/direction.ts";
import { join, dirname } from "node:path";
import { ROOT, readJson, WORK } from "../lib/util.ts";
import { fileHash, hashOf, sha } from "./hash.ts";
import { usedLockPhrases } from "../pipeline/prompts.ts";
import { effectiveVisualEngine, type Project } from "../project.ts";
import type { Script } from "../types.ts";

export type NodeKind = "script" | "voice" | "mix" | "visual" | "compose" | "render" | "qa" | "meta";
export type NodeStatus = "fresh" | "stale" | "missing" | "pinned" | "source";

export interface NodeRecord { inputs: Record<string, string>; output: string; at: string }
export type Manifest = Record<string, NodeRecord>;

export interface PlanNode {
  id: string; kind: NodeKind; sceneId?: string; label: string;
  status: NodeStatus; deps: string[];
  /** Why this node is not fresh, in plain words. */
  reasons: string[];
  /** Input names that changed on THIS node (not inherited from upstream). */
  changed: string[];
  /** Ids of upstream nodes whose own inputs changed — the edits that led here. */
  rootCauses: string[];
}
export interface Plan { nodes: PlanNode[]; stale: string[]; upToDate: boolean }

export const kindOf = (id: string): NodeKind => id.split(":")[0] as NodeKind;
export const sceneOf = (id: string) => id.split(":")[1];

// ---------- manifest
const manifestPath = (pr: Project) => pr.p("manifest.json");
export function loadManifest(pr: Project): Manifest {
  return existsSync(manifestPath(pr)) ? readJson<Manifest>(manifestPath(pr)) : {};
}
export function record(pr: Project, id: string, inputs: Record<string, string>) {
  const m = loadManifest(pr);
  let output = nodeOutput(pr, id);
  if (kindOf(id) === "visual" && output === "missing") output = "placeholder";
  m[id] = { inputs, output, at: new Date().toISOString() };
  mkdirSync(dirname(manifestPath(pr)), { recursive: true });
  writeFileSync(manifestPath(pr), JSON.stringify(m, null, 2) + "\n");
}
/** True when the node was built from exactly the current inputs and its output still exists. */
export function isFresh(pr: Project, id: string): boolean {
  const rec = loadManifest(pr)[id];
  if (!rec || hashOf(nodeInputs(pr, id)) !== hashOf(rec.inputs)) return false;
  return nodeOutput(pr, id) !== "missing" || kindOf(id) === "visual";
}
export function forget(pr: Project, id: string) {
  const m = loadManifest(pr);
  if (id in m) { delete m[id]; writeFileSync(manifestPath(pr), JSON.stringify(m, null, 2) + "\n"); }
}

// ---------- helpers
export const readScript = (pr: Project): Script | null => (existsSync(pr.p("script.json")) ? readJson<Script>(pr.p("script.json")) : null);

export function assetFile(pr: Project, sceneId: string): string | null {
  const dir = pr.p("assets");
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).find(n => new RegExp(`^${sceneId}\\.(png|jpe?g|webp|gif|mp4|mov|webm)$`, "i").test(n));
  return f ? join(dir, f) : null;
}
export const assetMetaPath = (pr: Project, sceneId: string) => pr.p("assets", `${sceneId}.meta.json`);
export type AssetSource = "upload" | "folder" | "generated";
export function assetSource(pr: Project, sceneId: string): AssetSource | null {
  if (!assetFile(pr, sceneId)) return null;
  const mp = assetMetaPath(pr, sceneId);
  return existsSync(mp) ? (readJson<{ source: AssetSource }>(mp).source) : "upload"; // unknown file = user-supplied
}
export const isPinnedAsset = (src: AssetSource | null) => src === "upload" || src === "folder";

export function musicFile(pr: Project): string | null {
  for (const d of [pr.p("assets"), join(WORK, "assets", "music", pr.format.id), join(WORK, "assets", "music")]) {
    if (!existsSync(d)) continue;
    const f = readdirSync(d).find(n => /\.(mp3|wav|m4a|ogg)$/i.test(n));
    if (f) return join(d, f);
  }
  return null;
}

export function voiceEngine(pr: Project) {
  const { tts } = pr.config.providers, v = pr.config.voice;
  return hashOf({ tts, language: v.language,
    voice: tts === "elevenlabs" ? v.elevenlabsVoiceId : tts === "piper" ? v.piperModel : tts === "kokoro" ? (v.kokoroVoice ?? "af_heart") : undefined,
    // Per-role voices are used by dialogue scenes and overrides in settings must invalidate cached clips too.
    roles: v.roles ?? null,
    wps: tts === "silent" ? v.wordsPerSecond : undefined,
    pace: (({ lengthScale, sentencePause }) => [lengthScale, sentencePause])(paceOf(pr.config, pr.style?.delivery)) });
}

const COMPOSE_SRC = join(ROOT, "src", "pipeline", "compose.ts");
const PRESENTER_SRC = join(ROOT, "src", "pipeline", "presenters.ts");
const sceneIds = (pr: Project) => readScript(pr)?.scenes.map(s => s.id) ?? [];

// ---------- inputs & outputs per node
export function nodeInputs(pr: Project, id: string): Record<string, string> {
  const s = readScript(pr);
  const kind = kindOf(id), sid = sceneOf(id);
  const scene = s?.scenes.find(x => x.id === sid);
  switch (kind) {
    case "voice": return {
      narration: hashOf(scene?.narration ?? null), engine: voiceEngine(pr),
      // Dialogue: only lines & the specific speakers talking in THIS scene invalidate this clip.
      ...(scene?.lines?.length ? {
        lines: hashOf({
          l: scene.lines,
          cast: (s?.cast ?? [])
            .filter(c => scene.lines!.some(ln => ln.speaker === c.id))
            .map(c => [c.id, c.voice, c.kokoroVoice ?? "", c.piperModel ?? "", c.elevenlabsVoiceId ?? ""]),
        }),
      } : {}),
    };
    case "visual": return {
      prompt: hashOf(scene?.visual.prompt ?? null), style: hashOf(s?.styleBible ?? null), artStyle: hashOf(pr.style?.imagePrompt ?? null), provider: pr.config.providers.image,
      options: hashOf(pr.styleOptions ?? null),
      visualEngine: pr.visualEngine ?? "auto",
      locks: hashOf(s && sid ? usedLockPhrases(s, sid) : null),
      // Code-drawn diagrams are keyed to the narration's words and the on-screen text, so those matter too.
      ...(effectiveVisualEngine(pr) === "scenes" ? { graphics: hashOf({ v: 2, n: scene?.narration, o: scene?.onScreen, s: scene?.visual.setting, u: scene?.visual.subjects, a: scene?.visual.action }) } : {}),
      ...(effectiveVisualEngine(pr) === "scenes" ? { direction: hashOf((d => d ? { m: d.mode, p: d.palette, f: d.fonts, mo: d.motif, n: d.drawingNotes } : null)(loadDirection(pr))) } : {}),
      // The presenter's place in this scene shapes the composition (only when it is on screen, so toggling it elsewhere doesn't redraw).
      ...(effectiveVisualEngine(pr) === "scenes" && s && sid && presenterBrief(pr, s, sid) ? { presenter: hashOf(presenterBrief(pr, s, sid)) } : {}),
      // Explainer-video film mode authors ONE continuous film from all scenes + exact voice timing.
      // Not which AI wrote it: the hosted website reads this state without one, and would call every film out of date.
      ...(effectiveVisualEngine(pr) === "film" ? {
        film: hashOf({
          title: s?.title ?? "",
          scenes: s?.scenes ?? [],
          timing: existsSync(pr.p("timing.json")) ? fileHash(pr.p("timing.json")) : null,
          topic: existsSync(pr.p("brief.json")) ? (readJson<any>(pr.p("brief.json"))?.topic ?? null) : null,
          style: pr.style.explainerExample,
          label: pr.style.label,
          video: pr.config.video,
        }),
      } : {}),
    };
    case "mix": {
      const o: Record<string, string> = { music: musicFile(pr) ? fileHash(musicFile(pr)!) : "none", audioCfg: hashOf(pr.config.audio), tail: String(paceOf(pr.config, pr.style?.delivery).sceneTail) };
      for (const x of sceneIds(pr)) o[`voice:${x}`] = nodeOutput(pr, `voice:${x}`);
      return o;
    }
    case "compose": {
      const o: Record<string, string> = {
        look: hashOf({ hook: s?.hook, scenes: s?.scenes.map(x => ({ id: x.id, onScreen: x.onScreen, motion: x.visual.motion })) }),
        theme: hashOf({ t: pr.format.theme, c: pr.format.captionChunk, v: pr.config.video, ch: pr.config.channel, m: pr.style?.motion ?? null, x: pr.style?.texture ?? null, o: pr.styleOptions ?? null }),
        mix: nodeOutput(pr, "mix"), composer: fileHash(COMPOSE_SRC),
        direction: hashOf(loadDirection(pr) ? { ...loadDirection(pr), at: 0, provider: 0 } : null),
        presenter: hashOf(s ? { k: presenterKey(pr), b: beatsFor(pr, s), src: fileHash(PRESENTER_SRC) } : null),
      };
      for (const x of sceneIds(pr)) o[`visual:${x}`] = nodeOutput(pr, `visual:${x}`);
      return o;
    }
    case "render": {
      const b = existsSync(pr.p("brief.json")) ? readJson<{ renderQuality?: string }>(pr.p("brief.json")) : {};
      const q = b.renderQuality ?? process.env.STUDIO_RENDER_QUALITY ?? "looks";
      return { compose: nodeOutput(pr, "compose"), ...(q !== "looks" ? { quality: q } : {}), ...(process.env.STUDIO_WATERMARK === "1" ? { watermark: true } : {}) };
    }
    case "qa": return { render: nodeOutput(pr, "render"), script: hashOf(s), timing: fileHash(pr.p("timing.json")) };
    case "meta": return { script: hashOf(s), format: pr.format.id, channel: hashOf(pr.config.channel) };
    default: return {};
  }
}

/** Hash of what the node actually produced on disk right now ("missing" if absent). */
export function nodeOutput(pr: Project, id: string): string {
  const kind = kindOf(id), sid = sceneOf(id);
  switch (kind) {
    case "script": return fileHash(pr.p("script.json"));
    case "voice": {
      const j = pr.p("audio", `${sid}.json`);
      if (!existsSync(j)) return "missing";
      const f = readJson<{ file: string }>(j).file;
      return existsSync(f) ? hashOf({ j: fileHash(j), a: fileHash(f) }) : "missing";
    }
    case "mix": return existsSync(pr.p("timing.json")) && existsSync(pr.p("audio", "mix.m4a"))
      ? hashOf({ t: fileHash(pr.p("timing.json")), a: fileHash(pr.p("audio", "mix.m4a")) }) : "missing";
    case "visual": {
      const a = assetFile(pr, sid);
      const g = pr.p("assets", `${sid}.graphic.json`);
      const film = pr.p("video", "film.html");
      return a ? fileHash(a) : existsSync(g) ? fileHash(g) : effectiveVisualEngine(pr) === "film" && existsSync(film) ? fileHash(film) : (loadManifest(pr)[id] ? "placeholder" : "missing");
    }
    case "compose": {
      const film = pr.p("video", "film.html");
      return effectiveVisualEngine(pr) === "film" && existsSync(film) ? fileHash(film) : fileHash(pr.p("video", "index.html"));
    }
    case "render": return fileHash(pr.p("out", `${pr.slug}.mp4`));
    case "qa": return fileHash(pr.p("qa.json"));
    case "meta": return fileHash(pr.p("out", "publish.json"));
  }
  return "missing";
}

export function depsOf(pr: Project, id: string): string[] {
  const ids = sceneIds(pr);
  switch (kindOf(id)) {
    case "voice": case "visual": case "meta": return ["script"];
    case "mix": return ids.map(x => `voice:${x}`);
    case "compose": return ["mix", ...ids.map(x => `visual:${x}`)];
    case "render": return ["compose"];
    case "qa": return ["render"];
    default: return [];
  }
}

/** Topological order for the current script. */
export function allNodes(pr: Project): string[] {
  const ids = sceneIds(pr);
  return ["script", ...ids.map(x => `voice:${x}`), "mix", ...ids.map(x => `visual:${x}`), "compose", "render", "qa", "meta"];
}

const LABEL: Record<NodeKind, string> = { script: "Script", voice: "Voice", mix: "Audio mix", visual: "Visual", compose: "Layout & captions", render: "Video render", qa: "Quality check", meta: "Publish kit" };

export function plan(pr: Project): Plan {
  const manifest = loadManifest(pr);
  const byId = new Map<string, PlanNode>();
  const nodes: PlanNode[] = [];
  for (const id of allNodes(pr)) {
    const kind = kindOf(id), sceneId = sceneOf(id);
    const deps = depsOf(pr, id);
    const n: PlanNode = { id, kind, sceneId, label: sceneId ? `${LABEL[kind]} · ${sceneId}` : LABEL[kind], status: "fresh", deps, reasons: [], changed: [], rootCauses: [] };
    if (kind === "script") {
      n.status = existsSync(pr.p("script.json")) ? "source" : "missing";
      if (n.status === "missing") n.reasons.push("No script yet.");
    } else if (kind === "visual" && isPinnedAsset(assetSource(pr, sceneId!))) {
      n.status = "pinned";
      const rec = manifest[id];
      if (rec && rec.inputs.prompt !== nodeInputs(pr, id).prompt) n.reasons.push("The picture prompt changed after you uploaded this file — your upload is kept; replace it if it no longer fits.");
    } else {
      const rec = manifest[id];
      const out = nodeOutput(pr, id);
      const cur = nodeInputs(pr, id);
      if (!rec) { n.status = "missing"; n.reasons.push("Not built yet."); }
      else if (kind === "visual" && effectiveVisualEngine(pr) === "film" && !existsSync(pr.p("video", "film.html"))) { n.status = "missing"; n.reasons.push("The film is not drawn yet."); }
      else if (out === "missing" && !(kind === "visual")) { n.status = "missing"; n.reasons.push("Output file is gone."); }
      else {
        for (const k of Object.keys({ ...rec.inputs, ...cur })) if (rec.inputs[k] !== cur[k]) n.changed.push(k);
        if (n.changed.length) { n.status = "stale"; n.reasons.push(...n.changed.map(k => describeChange(id, k))); n.rootCauses.push(id); }
      }
    }
    // inherited staleness
    if (n.status === "fresh" || n.status === "pinned") {
      const bad = deps.map(d => byId.get(d)!).filter(d => d && ["stale", "missing"].includes(d.status));
      if (bad.length && n.status === "fresh") {
        n.status = "stale";
        n.reasons.push(`Waiting on ${bad.slice(0, 3).map(b => b.label).join(", ")}${bad.length > 3 ? ` +${bad.length - 3} more` : ""}.`);
      }
    }
    for (const d of deps) { const dn = byId.get(d); if (dn && (dn.status === "stale" || dn.status === "missing")) n.rootCauses.push(...dn.rootCauses.length ? dn.rootCauses : [dn.id]); }
    n.rootCauses = [...new Set(n.rootCauses)];
    byId.set(id, n); nodes.push(n);
  }
  const stale = nodes.filter(n => n.status === "stale" || n.status === "missing").map(n => n.id);
  return { nodes, stale, upToDate: stale.length === 0 };
}

function describeChange(id: string, key: string): string {
  const kind = kindOf(id);
  if (kind === "voice") return key === "narration" ? "The narration for this scene was edited." : key === "lines" ? "A line, its speaker or a cast voice changed." : "The narrator or voice settings changed.";
  if (kind === "visual") return key === "prompt" ? "The picture idea was edited." : key === "style" ? "The style guide changed." : key === "locks" ? "A character used in this scene changed." : key === "artStyle" ? "The art style changed." : key === "graphics" ? "The narration or on-screen text the diagram is timed to changed." : "The picture maker changed.";
  if (kind === "mix") return key.startsWith("voice:") ? `Voice for scene ${key.slice(6)} changed.` : key === "music" ? "The music bed changed." : "Audio settings changed.";
  if (kind === "compose") return key.startsWith("visual:") ? `Picture for scene ${key.slice(7)} changed.` : key === "mix" ? "Audio changed." : key === "look" ? "On-screen text or camera motion was edited." : key === "theme" ? "The art style, theme, size or channel settings changed." : "The layout was updated.";
  if (kind === "render") return key === "watermark" ? "Your plan changed, so the credit line did too." : key === "quality" ? "The video quality setting changed." : "The layout changed.";
  if (kind === "qa") return key === "render" ? "The video changed." : "The script or timing changed.";
  if (kind === "meta") return "The script or channel details changed.";
  return `${key} changed.`;
}

/** Root-to-node chain for the UI: "script edit → voice:s2 → mix → compose → render". */
export function backtrace(p: Plan, id: string): { node: string; label: string; status: NodeStatus; reasons: string[] }[] {
  const byId = new Map(p.nodes.map(n => [n.id, n]));
  const seen = new Set<string>(); const out: { node: string; label: string; status: NodeStatus; reasons: string[] }[] = [];
  const walk = (x: string) => {
    if (seen.has(x)) return; seen.add(x);
    const n = byId.get(x); if (!n) return;
    for (const d of n.deps) { const dn = byId.get(d); if (dn && (dn.status === "stale" || dn.status === "missing")) walk(d); }
    out.push({ node: n.id, label: n.label, status: n.status, reasons: n.reasons });
  };
  walk(id);
  return out;
}

export { sha };
