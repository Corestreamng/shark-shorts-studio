import { join } from "node:path";
import { existsSync } from "node:fs";
import { ROOT, readJson } from "./lib/util.ts";
import type { FormatConfig, FormatId, StudioConfig } from "./types.ts";

export interface Project {
  slug: string;
  dir: string;
  p: (...parts: string[]) => string;
  config: StudioConfig;
  format: FormatConfig;
}

export function loadConfig(): StudioConfig {
  const base = readJson<StudioConfig>(join(ROOT, "config", "studio.json"));
  const local = join(ROOT, "config", "studio.local.json");
  const o = existsSync(local) ? readJson<Partial<StudioConfig>>(local) : {};
  const cfg = {
    channel: { ...base.channel, ...o.channel },
    providers: { ...base.providers, ...o.providers },
    voice: { ...base.voice, ...o.voice },
    video: { ...base.video, ...o.video },
    audio: { ...base.audio, ...o.audio },
  };
  // Environment overrides (CI / tests): STUDIO_LLM, STUDIO_TTS, STUDIO_IMAGE
  if (process.env.STUDIO_LLM) cfg.providers.llm = process.env.STUDIO_LLM;
  if (process.env.STUDIO_TTS) cfg.providers.tts = process.env.STUDIO_TTS;
  if (process.env.STUDIO_IMAGE) cfg.providers.image = process.env.STUDIO_IMAGE;
  return cfg;
}

export function loadFormat(id: FormatId): FormatConfig {
  const f = join(ROOT, "formats", id, "format.json");
  if (!existsSync(f)) throw new Error(`Unknown format "${id}". Available: howto, animated-story, mythic`);
  return readJson<FormatConfig>(f);
}

export function openProject(slug: string): Project {
  const dir = join(ROOT, "projects", slug);
  const brief = join(dir, "brief.json");
  if (!existsSync(brief)) throw new Error(`No project "${slug}". Create it with: npm run new -- <format> "<topic>"`);
  const { format } = readJson<{ format: FormatId }>(brief);
  return {
    slug, dir, p: (...parts) => join(dir, ...parts),
    config: loadConfig(), format: loadFormat(format),
  };
}
