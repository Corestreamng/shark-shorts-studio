/** Art styles (how it looks and moves) and drama styles (what kind of story). Both are picked per project. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson } from "./lib/util.ts";
import type { FormatConfig } from "./types.ts";

export interface ArtStyle {
  id: string; label: string; blurb: string; formats: string[];
  /** Prefix for every generated picture, so the whole video shares one medium. */
  imagePrompt: string;
  theme: FormatConfig["theme"];
  texture: "none" | "grain" | "paper" | "grid";
  motion: { camera: string; arrive: string; title: "blur-words" | "line-blur" | "word-ink" | "pop" | "slot"; transition: "cut" | "fade" | "wipe"; pace: "brisk" | "steady" | "gentle" | "tense" };
  swatch: string[];
  /** "code": each scene is an animated diagram Claude writes (SVG + GSAP), timed to the narration's words. */
  graphics?: "code";
  /** Words per caption chunk (overrides the format). */
  captionChunk?: number;
  /** Length target (overrides the format), e.g. long-form diagram explainers run 1.5-3 minutes. */
  targetSeconds?: [number, number];
  /** Optional pace override for this style (fields it sets win over Settings; see src/pipeline/pace.ts). */
  delivery?: { lengthScale?: number; sentencePause?: number; sceneTail?: number; wordsPerSecond?: number };
}
export interface DramaStyle { id: string; label: string; blurb: string; promise: string; beats: string[]; cliffhanger: string; avoid: string[] }

const dirOf = (k: "art" | "drama") => join(ROOT, "styles", k);
const list = <T>(k: "art" | "drama") => readdirSync(dirOf(k)).filter(f => f.endsWith(".json")).sort().map(f => readJson<T>(join(dirOf(k), f)));

export const listArtStyles = (formatId?: string) => list<ArtStyle>("art").filter(s => !formatId || s.formats.includes(formatId));
export const listDramaStyles = () => list<DramaStyle>("drama");

export function loadArtStyle(id: string): ArtStyle {
  const f = join(dirOf("art"), `${id}.json`);
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(f)) throw new Error(`Unknown art style "${id}". Available: ${listArtStyles().map(s => s.id).join(", ")}`);
  return readJson<ArtStyle>(f);
}
export function loadDramaStyle(id: string): DramaStyle {
  const f = join(dirOf("drama"), `${id}.json`);
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(f)) throw new Error(`Unknown drama style "${id}". Available: ${listDramaStyles().map(s => s.id).join(", ")}`);
  return readJson<DramaStyle>(f);
}

/** The writer's brief for a drama style, plus the shared short-drama craft rules. */
export function dramaBrief(d: DramaStyle): string {
  const craft = readFileSync(join(dirOf("drama"), "craft.md"), "utf8");
  return `DRAMA STYLE: ${d.label}\nPromise to the viewer: ${d.promise}\nBeats:\n${d.beats.map(b => `- ${b}`).join("\n")}\nCliffhanger: ${d.cliffhanger}\nAvoid: ${d.avoid.join("; ")}\n\n${craft}`;
}

/** Whether a drama style applies: dialogue dramas and narrated legends. */
export const usesDramaStyle = (formatId: string) => formatId === "drama" || formatId === "mythic" || formatId === "animated-story";
