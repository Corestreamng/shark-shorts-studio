import { join } from "node:path";
import { kokoroFiles } from "./lib/paths.ts";
import { existsSync, readdirSync } from "node:fs";
import { ROOT, readJson, WORK } from "./lib/util.ts";
import { FORMAT_IDS, type ConversationOptions, type FormatConfig, type FormatId, type NarrativeMode, type StudioConfig, type VisualEngine } from "./types.ts";
import { loadArtStyle, loadDramaStyle, resolveStyleOptions, usesDramaStyle, type ArtStyle, type DramaStyle, type StyleOptions } from "./styles.ts";

export interface Project {
  slug: string;
  dir: string;
  p: (...parts: string[]) => string;
  config: StudioConfig;
  format: FormatConfig;
  /** Art style in effect (the project's pick, else the format default). Its theme overrides the format's. */
  style: ArtStyle | null;
  styleOptions: StyleOptions;
  dramaStyle: DramaStyle | null;
  /** Optional explicit user override for narrative mode (auto-detected when absent). */
  narrativeMode?: NarrativeMode;
  /** Visual engine override ("auto" respects the selected style's native engine). */
  visualEngine?: VisualEngine;
  /** Skip auto-running review and look-review on Standard/Delivery builds. */
  skipAutoReview?: boolean;
  /** Target video duration in seconds from brief.json (when explicitly set). */
  durationSeconds?: number;
  conversation?: ConversationOptions;
}

export interface Brief {
  /** Narrator for this video only; empty means the studio default. */
  kokoroVoice?: string;
  /** Reading speed for this video only: below 1 is faster, above 1 is slower. */
  voiceSpeed?: number;
  /** Channel details this video was made with; empty means the studio's. */
  channel?: { name?: string; handle?: string; niche?: string };
  format: FormatId;
  topic: string;
  notes?: string;
  style?: string;
  styleOptions?: StyleOptions;
  dramaStyle?: string;
  durationSeconds?: number;
  renderQuality?: "draft" | "looks" | "delivery";
  narrativeMode?: NarrativeMode;
  visualEngine?: VisualEngine;
  skipAutoReview?: boolean;
  assetsDir?: string;
  docsDir?: string;
  conversation?: ConversationOptions;
  createdAt?: string;
}

/** True when a scene of this video shows the user's own picture or clip (a file with no note of its source is theirs too). */
function hasOwnFiles(pr: Project): boolean {
  const dir = pr.p("assets");
  if (!existsSync(dir)) return false;
  const files = readdirSync(dir).map(f => /^(.+)\.(png|jpe?g|webp|gif|mp4|mov|webm)$/i.exec(f)?.[1]).filter(id => id !== undefined);
  if (!files.length || !existsSync(pr.p("script.json"))) return false;
  const scenes = new Set(readJson<{ scenes?: { id: string }[] }>(pr.p("script.json")).scenes?.map(s => s.id));
  return files.some(id => {
    if (!scenes.has(id)) return false;
    const meta = pr.p("assets", `${id}.meta.json`);
    return !existsSync(meta) || readJson<{ source: string }>(meta).source !== "generated";
  });
}

/**
 * Resolve which visual engine renders this project ("film" | "scenes" | "images").
 * One continuous film cannot show the user's own files, so with one of those in it the other scenes are drawn one by one.
 */
export function effectiveVisualEngine(pr: Project): "film" | "scenes" | "images" {
  const engine = styleEngine(pr);
  return engine === "film" && pr.style?.graphics === "code" && hasOwnFiles(pr) ? "scenes" : engine;
}

function styleEngine(pr: Project): "film" | "scenes" | "images" {
  const pref = pr.visualEngine ?? "auto";
  if (pref === "scenes" && pr.style?.graphics === "code") return "scenes";
  if (pref === "film" && pr.style?.explainerExample) return "film";
  if (pr.style?.explainerExample) return "film";
  if (pr.style?.graphics === "code") return "scenes";
  return "images";
}

export function loadConfig(): StudioConfig {
  const base = readJson<StudioConfig>(join(ROOT, "config", "studio.json"));
  const local = join(WORK, "config", "studio.local.json");
  const o = existsSync(local) ? readJson<Partial<StudioConfig>>(local) : {};
  const cfg = {
    ...base,
    ...o,
    channel: { ...base.channel, ...o.channel },
    providers: { ...base.providers, ...o.providers },
    voice: {
      ...base.voice, ...o.voice,
      // Per-role voices merge so saving one role never erases the others.
      ...(base.voice.roles || o.voice?.roles ? { roles: { ...(base.voice.roles ?? {}), ...(o.voice?.roles ?? {}) } } : {}),
    },
    presenter: { ...base.presenter, ...o.presenter } as StudioConfig["presenter"],
    video: { ...base.video, ...o.video },
    audio: { ...base.audio, ...o.audio },
    // Global style customisation defaults saved from Settings apply to every project that doesn't override them.
    styleDefaults: { ...(base.styleDefaults ?? {}), ...(o.styleDefaults ?? {}) },
  };
  // Environment overrides (CI / tests): STUDIO_LLM, STUDIO_TTS, STUDIO_IMAGE
  if (process.env.STUDIO_LLM) cfg.providers.llm = process.env.STUDIO_LLM;
  if (process.env.STUDIO_TTS) cfg.providers.tts = process.env.STUDIO_TTS;
  if (process.env.STUDIO_IMAGE) cfg.providers.image = process.env.STUDIO_IMAGE;
  // "auto" voice: the best engine installed here (npm run setup installs Kokoro).
  if (cfg.providers.tts === "auto") cfg.providers.tts = kokoroFiles() ? "kokoro" : cfg.voice.piperModel && existsSync(cfg.voice.piperModel) ? "piper" : "silent";
  return cfg;
}

export function loadFormat(id: FormatId): FormatConfig {
  const f = join(ROOT, "formats", id, "format.json");
  if (!existsSync(f)) throw new Error(`Unknown format "${id}". Available: ${FORMAT_IDS.join(", ")}`);
  return readJson<FormatConfig>(f);
}

export function openProject(slug: string): Project {
  const dir = join(WORK, "projects", slug);
  if (!existsSync(join(dir, "brief.json"))) throw new Error(`No project "${slug}". Create it with: npm run new -- <format> "<topic>"`);
  return projectFrom(dir, slug);
}

/** A project in any folder (previews build in a scratch copy), optionally with its settings changed for that copy only. */
export function projectFrom(dir: string, slug: string, over: { config?: Partial<StudioConfig>; style?: string; styleOptions?: StyleOptions } = {}): Project {
  const brief = join(dir, "brief.json");
  const b = readJson<Brief>(brief);
  const format = loadFormat(b.format);
  const styleId = over.style ?? b.style ?? format.defaultStyle;
  let style: ArtStyle | null = null;
  if (styleId) {
    try { style = loadArtStyle(styleId); }
    catch { style = format.defaultStyle ? loadArtStyle(format.defaultStyle) : null; }
  }
  const baseCfg = loadConfig();
  const styleOptions = resolveStyleOptions(style, baseCfg.styleDefaults as StyleOptions | undefined, over.styleOptions ?? b.styleOptions);
  const theme = {
    ...format.theme,
    ...(style?.theme ?? {}),
    ...(styleOptions.ground ? { ground: styleOptions.ground } : {}),
    ...(styleOptions.ink ? { ink: styleOptions.ink } : {}),
    ...(styleOptions.accent ? { accent: styleOptions.accent } : {}),
    ...(styleOptions.accent2 ? { accent2: styleOptions.accent2 } : {}),
    ...(styleOptions.font ? { font: styleOptions.font } : {}),
    ...(styleOptions.captionStyle && ["pop", "bar", "bar-light", "serif-fill", "sans-fill", "paper-card", "arcade-outline"].includes(styleOptions.captionStyle)
      ? { captionStyle: styleOptions.captionStyle as FormatConfig["theme"]["captionStyle"] } : {}),
  };
  const customRange: [number, number] | undefined =
    typeof b.durationSeconds === "number" && Number.isFinite(b.durationSeconds) && b.durationSeconds >= 10
      ? [Math.max(8, Math.round(b.durationSeconds * 0.85)), Math.round(b.durationSeconds * 1.15)]
      : undefined;
  // The art style's palette and font replace the format theme, so one switch restyles the whole video.
  const fmt = style || Object.keys(styleOptions).length || customRange
    ? { ...format, theme, ...(style?.targetSeconds ? { targetSeconds: style.targetSeconds } : {}), ...(customRange ? { targetSeconds: customRange } : {}) }
    : format;
  // A narrator picked for this video alone wins over the studio-wide one.
  const voice = b.kokoroVoice || b.voiceSpeed ? { ...baseCfg.voice, ...over.config?.voice, ...(b.kokoroVoice ? { kokoroVoice: b.kokoroVoice } : {}), ...(b.voiceSpeed ? { speed: b.voiceSpeed } : {}) } : null;
  const video = styleOptions.aspect === "16:9" ? { ...baseCfg.video, width: 1920, height: 1080 }
    : styleOptions.aspect === "9:16" ? { ...baseCfg.video, width: 1080, height: 1920 }
    : baseCfg.video;
  const dramaStyle = b.dramaStyle && usesDramaStyle(b.format) ? loadDramaStyle(b.dramaStyle) : null;
  const narrativeMode: NarrativeMode | undefined = b.narrativeMode === "teaching" || b.narrativeMode === "documentary" || b.narrativeMode === "story" ? b.narrativeMode : undefined;
  const visualEngine: VisualEngine | undefined = b.visualEngine === "auto" || b.visualEngine === "scenes" || b.visualEngine === "film" ? b.visualEngine : undefined;
  const skipAutoReview = b.skipAutoReview === true ? true : undefined;
  const durationSeconds = typeof b.durationSeconds === "number" && Number.isFinite(b.durationSeconds) && b.durationSeconds >= 10 ? b.durationSeconds : undefined;
  return {
    slug, dir, p: (...parts) => join(dir, ...parts),
    config: { ...baseCfg, ...over.config, video: { ...video, ...(over.config?.video ?? {}) }, ...(voice ? { voice } : {}), ...(b.channel ? { channel: { ...baseCfg.channel, ...b.channel } } : {}) } as StudioConfig,
    format: fmt, style, styleOptions, dramaStyle,
    ...(narrativeMode ? { narrativeMode } : {}),
    ...(visualEngine ? { visualEngine } : {}),
    ...(skipAutoReview ? { skipAutoReview } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(b.conversation ? { conversation: b.conversation } : {}),
  };
}
