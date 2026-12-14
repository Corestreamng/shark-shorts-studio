import { join } from "node:path";
import { kokoroFiles } from "./lib/paths.ts";
import { existsSync } from "node:fs";
import { ROOT, readJson, WORK } from "./lib/util.ts";
import { FORMAT_IDS, type FormatConfig, type FormatId, type StudioConfig } from "./types.ts";
import { loadArtStyle, loadDramaStyle, usesDramaStyle, type ArtStyle, type DramaStyle } from "./styles.ts";

export interface Project {
  slug: string;
  dir: string;
  p: (...parts: string[]) => string;
  config: StudioConfig;
  format: FormatConfig;
  /** Art style in effect (the project's pick, else the format default). Its theme overrides the format's. */
  style: ArtStyle | null;
  dramaStyle: DramaStyle | null;
}

export interface Brief { format: FormatId; topic: string; notes?: string; style?: string; dramaStyle?: string; createdAt?: string }

export function loadConfig(): StudioConfig {
  const base = readJson<StudioConfig>(join(ROOT, "config", "studio.json"));
  const local = join(WORK, "config", "studio.local.json");
  const o = existsSync(local) ? readJson<Partial<StudioConfig>>(local) : {};
  const cfg = {
    channel: { ...base.channel, ...o.channel },
    providers: { ...base.providers, ...o.providers },
    voice: { ...base.voice, ...o.voice },
    presenter: { ...base.presenter, ...o.presenter } as StudioConfig["presenter"],
    video: { ...base.video, ...o.video },
    audio: { ...base.audio, ...o.audio },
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
export function projectFrom(dir: string, slug: string, over: { config?: Partial<StudioConfig>; style?: string } = {}): Project {
  const brief = join(dir, "brief.json");
  const b = readJson<Brief>(brief);
  const format = loadFormat(b.format);
  const styleId = over.style ?? b.style ?? format.defaultStyle;
  const style = styleId ? loadArtStyle(styleId) : null;
  // The art style's palette and font replace the format theme, so one switch restyles the whole video.
  const fmt = style ? { ...format, theme: { ...format.theme, ...style.theme }, ...(style.targetSeconds ? { targetSeconds: style.targetSeconds } : {}) } : format;
  const dramaStyle = b.dramaStyle && usesDramaStyle(b.format) ? loadDramaStyle(b.dramaStyle) : null;
  return { slug, dir, p: (...parts) => join(dir, ...parts), config: { ...loadConfig(), ...over.config } as StudioConfig, format: fmt, style, dramaStyle };
}
