/** Art styles (how it looks and moves) and drama styles (what kind of story). Both are picked per project. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson } from "./lib/util.ts";
import type { FormatConfig, PersonalityPreset } from "./types.ts";

export const DISPLAY_FONTS = ["EB Garamond", "Playfair Display", "Inter", "Montserrat", "Poppins", "Oswald", "Archivo Black", "Lato", "Nunito", "Open Sans", "Roboto"] as const;
export const LABEL_FONTS = ["IBM Plex Mono", "JetBrains Mono", "Space Mono", "Source Code Pro", "Inter", "Montserrat"] as const;
export const MOTION_INTENSITIES = ["calm", "normal", "energetic"] as const;
export const DENSITIES = ["minimal", "balanced", "rich"] as const;
export const STYLE_CAPTION_STYLES = ["pop", "bar", "bar-light", "serif-fill", "sans-fill", "paper-card", "arcade-outline"] as const;
export const ASPECTS = ["9:16", "16:9"] as const;

export interface StyleOptions {
  mode?: "dark" | "light";
  ground?: string;
  ink?: string;
  accent?: string;
  accent2?: string;
  font?: string;
  labelFont?: string;
  motionIntensity?: (typeof MOTION_INTENSITIES)[number];
  density?: (typeof DENSITIES)[number];
  captionStyle?: (typeof STYLE_CAPTION_STYLES)[number];
  aspect?: (typeof ASPECTS)[number];
  seed?: string;
}

export const STYLE_OPTIONS_META = {
  modes: ["dark", "light"] as const,
  fonts: DISPLAY_FONTS,
  labelFonts: LABEL_FONTS,
  motionIntensities: MOTION_INTENSITIES,
  densities: DENSITIES,
  captionStyles: STYLE_CAPTION_STYLES,
  aspects: ASPECTS,
  accents: ["#e3a857", "#ff5a36", "#4cc9ff", "#3ddc97", "#ffd166", "#ff7ab6", "#7fd0e0", "#2b6cb0"],
};

const HEX6 = /^#[0-9a-f]{6}$/i;

/** Validate and clean user style customizations; unknown or invalid fields are dropped or clamped. */
export function cleanStyleOptions(raw: any): StyleOptions {
  if (!raw || typeof raw !== "object") return {};
  const out: StyleOptions = {};
  if (raw.mode === "dark" || raw.mode === "light") out.mode = raw.mode;
  for (const k of ["ground", "ink", "accent", "accent2"] as const) {
    if (typeof raw[k] === "string" && HEX6.test(raw[k].trim())) out[k] = raw[k].trim().toLowerCase();
  }
  if (typeof raw.font === "string" && (DISPLAY_FONTS as readonly string[]).includes(raw.font)) out.font = raw.font;
  if (typeof raw.labelFont === "string" && (LABEL_FONTS as readonly string[]).includes(raw.labelFont)) out.labelFont = raw.labelFont;
  if ((MOTION_INTENSITIES as readonly string[]).includes(raw.motionIntensity)) out.motionIntensity = raw.motionIntensity;
  if ((DENSITIES as readonly string[]).includes(raw.density)) out.density = raw.density;
  if ((STYLE_CAPTION_STYLES as readonly string[]).includes(raw.captionStyle)) out.captionStyle = raw.captionStyle;
  if ((ASPECTS as readonly string[]).includes(raw.aspect)) out.aspect = raw.aspect;
  if (raw.seed !== undefined && raw.seed !== null && String(raw.seed).trim()) out.seed = String(raw.seed).trim().slice(0, 40);
  return out;
}

/** Parse `--set key=value` CLI arguments with clear validation errors. */
export function parseStyleSetFlags(items: string[]): StyleOptions {
  const raw: Record<string, string> = {};
  const validKeys = new Set(["mode", "ground", "ink", "accent", "accent2", "font", "labelFont", "motionIntensity", "density", "captionStyle", "aspect", "seed"]);
  for (const item of items) {
    const eq = item.indexOf("=");
    if (eq <= 0) throw new Error(`Bad --set "${item}". Use key=value (e.g. --set accent=#ff5a36).`);
    const k = item.slice(0, eq).trim(), v = item.slice(eq + 1).trim();
    if (!validKeys.has(k)) throw new Error(`Unknown style option "${k}". Allowed: ${[...validKeys].join(", ")}`);
    raw[k] = v;
  }
  const cleaned = cleanStyleOptions(raw);
  for (const k of Object.keys(raw)) {
    if (!(k in cleaned)) throw new Error(`Invalid value "${raw[k]}" for style option "${k}".`);
  }
  return cleaned;
}

/** Merge user global defaults and per-project overrides over a style's own baseline. */
export function resolveStyleOptions(style: ArtStyle | null, defaults?: StyleOptions, project?: StyleOptions): StyleOptions {
  return {
    ...(style?.direction?.mode ? { mode: style.direction.mode } : {}),
    ...cleanStyleOptions(defaults),
    ...cleanStyleOptions(project),
  };
}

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
  /** Default narrator voice & sound bed profile for this style (used when the user hasn't picked another). */
  defaults?: { kokoroVoice?: string; sfxProfile?: string; bgmTag?: string };
  /** Replicated doorlessai/explainer-video template id under styles/examples/<id>/. */
  explainerExample?: string;
  /** Style-tailored personality ensembles & distinct speaker configurations for script generation. */
  personalities?: PersonalityPreset[];
  /** Suggested character personality traits / tones for this style's Script stage. */
  personalityTraits?: string[];
  /** Where it sits in the catalog, and where it came from (every style must say). */
  catalog?: CatalogMeta;
  /**
   * The look this style draws in. With lock:true every video in this style uses exactly this look (consistent, and no AI call
   * is spent choosing one); without it the look is the starting point and the AI art director may adapt it to the script.
   */
  direction?: {
    mode?: "dark" | "light";
    palette?: { dim?: string; grid?: string };
    fonts?: { caption: string; value: string; label: string };
    captionStyle?: "serif-fill" | "sans-fill" | "paper-card" | "arcade-outline";
    motif?: string;
    /** One or two sentences telling the diagram artist how this look is drawn. */
    drawingNotes?: string;
    lock?: boolean;
  };
}

/**
 * Catalog metadata. `engine` says how its pictures are made: "code" = drawn by code (the goal for every style);
 * "images" = uses pictures you add or generate (placeholder art until then).
 * `source` is the licence record: who made the idea, under what terms, and how we built it.
 */
export interface CatalogMeta {
  category: string;
  tags: string[];
  engine: "code" | "images";
  source: {
    origin: "ours" | "hyperframes" | "inspired-by";
    /** For "inspired-by": the project the idea came from (a name or URL), studied for behaviour. */
    inspiredBy?: string;
    /** "original" = we designed it; "adopted-MIT" = code taken under MIT (kept in THIRD_PARTY_NOTICES); "clean-room" = rebuilt from a behaviour description only. */
    method: "original" | "adopted-MIT" | "clean-room";
    /** The licence of what it came from: "original", "MIT", "Apache-2.0", or what the clean-room source's licence is. */
    licence: string;
    attribution?: string;
  };
}
export interface StyleCategory { id: string; label: string; blurb: string }
export interface DramaStyle { id: string; label: string; blurb: string; promise: string; beats: string[]; cliffhanger: string; avoid: string[] }

const dirOf = (k: "art" | "drama") => join(ROOT, "styles", k);
const list = <T>(k: "art" | "drama") => readdirSync(dirOf(k)).filter(f => f.endsWith(".json")).sort().map(f => readJson<T>(join(dirOf(k), f)));

export const listArtStyles = (formatId?: string) => list<ArtStyle>("art").filter(s => !formatId || s.formats.includes(formatId));
export const listDramaStyles = () => list<DramaStyle>("drama");

/** Backward-compatible mapping from earlier style slugs to replicated catalog styles. */
export const LEGACY_STYLE_ALIASES: Record<string, string> = {
  "clean-tech": "frosted-terminal-cli",
  "night-lab": "relativistic-well-shader",
  "bold-poster": "stomp-drum-typography",
  "cinematic-drama": "monochrome-noir-essay",
  "painterly": "storybook-paper-cutout",
  "paper-stickman": "history-chalk-qa",
  "photo-real": "obsidian-dossier-mystery",
  "picture-book": "painted-fable-stage",
  "risograph": "relief-halftone-map",
  "blueprint": "creator-stack-blueprint",
  "telestrator": "pitch-tactical-board",
  "pixel-rpg": "neural-glitch-hud",
  "bar-race": "animated-rank-race",
  "isometric-teardown": "silicon-trace-cutaway",
  "astro-orbit": "deep-cosmos-voyager",
  "stickman-minimal": "minimal-doodle-stick",
  "terminal-crt": "frosted-terminal-cli",
  "kinetic-type": "swiss-grid-kinetic",
  "caption-news": "viral-retention-card",
  "dark-documentary": "silicon-empire-docu",
  "flow-machine": "autonomous-flow-rig",
};

export function resolveStyleId(id: string): string {
  const f = join(dirOf("art"), `${id}.json`);
  if (/^[a-z0-9-]+$/.test(id) && existsSync(f)) return id;
  if (id in LEGACY_STYLE_ALIASES) return LEGACY_STYLE_ALIASES[id];
  return id;
}

export function loadArtStyle(id: string): ArtStyle {
  const actual = resolveStyleId(id);
  const f = join(dirOf("art"), `${actual}.json`);
  if (!/^[a-z0-9-]+$/.test(actual) || !existsSync(f)) throw new Error(`Unknown art style "${id}". Available: ${listArtStyles().slice(0, 12).map(s => s.id).join(", ")}…`);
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

export const listCategories = (): StyleCategory[] => readJson<StyleCategory[]>(join(ROOT, "styles", "categories.json"));

/** Catalog problems, in plain sentences. Empty = every style has a place and a licence record. */
export function validateCatalog(styles: ArtStyle[] = listArtStyles(), cats: StyleCategory[] = listCategories()): string[] {
  const problems: string[] = [];
  const catIds = new Set(cats.map(c => c.id));
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const s of styles) {
    const where = `style "${s.id}"`;
    if (ids.has(s.id)) problems.push(`${where}: duplicate id`);
    ids.add(s.id);
    const normLabel = s.label.trim().toLowerCase();
    if (!normLabel) problems.push(`${where}: label is empty`);
    else if (labels.has(normLabel)) problems.push(`${where}: duplicate label "${s.label}"`);
    labels.add(normLabel);
    if (s.explainerExample) {
      const demoFile = join(ROOT, "styles", "examples", s.explainerExample, "demo.html");
      const docFile = join(ROOT, "styles", "examples", s.explainerExample, "STYLE.md");
      if (!existsSync(demoFile) || !existsSync(docFile)) problems.push(`${where}: missing styles/examples/${s.explainerExample}/{demo.html,STYLE.md}`);
    }
    const c = s.catalog;
    if (!c) { problems.push(`${where}: no catalog block (category, tags, engine, source)`); continue; }
    if (!catIds.has(c.category)) problems.push(`${where}: unknown category "${c.category}"`);
    if (!Array.isArray(c.tags) || !c.tags.length) problems.push(`${where}: needs at least one tag`);
    if (!["code", "images"].includes(c.engine)) problems.push(`${where}: engine must be "code" or "images"`);
    const src = c.source;
    if (!src) { problems.push(`${where}: no source record`); continue; }
    if (!["ours", "hyperframes", "inspired-by"].includes(src.origin)) problems.push(`${where}: source.origin must be ours, hyperframes or inspired-by`);
    if (!["original", "adopted-MIT", "clean-room"].includes(src.method)) problems.push(`${where}: source.method must be original, adopted-MIT or clean-room`);
    if (!src.licence?.trim()) problems.push(`${where}: source.licence is empty`);
    if (src.origin === "inspired-by" && !src.inspiredBy?.trim()) problems.push(`${where}: inspired-by needs the project it came from`);
    if (src.origin === "ours" && src.method !== "original") problems.push(`${where}: our own styles are method "original"`);
    if (src.method === "adopted-MIT" && !/^MIT\b/.test(src.licence)) problems.push(`${where}: only MIT-licensed material may be adopted (licence is "${src.licence}")`);
    if (src.method === "adopted-MIT" && !src.attribution?.trim()) problems.push(`${where}: adopted material needs an attribution line`);
    // Material under non-commercial or personal-use terms can only ever be studied, never copied.
    if (src.method !== "clean-room" && /\b(NC|non-?commercial|personal)\b/i.test(src.licence)) problems.push(`${where}: a non-commercial or personal-use source can only be used clean-room`);
  }
  return problems;
}

/** The licence ledger as a document: generated from the style files, so it can't drift from them (a test checks). */
export function provenanceMarkdown(styles: ArtStyle[] = listArtStyles(), cats: StyleCategory[] = listCategories()): string {
  const label = new Map(cats.map(c => [c.id, c.label]));
  const rows = styles.map(s => {
    const c = s.catalog!;
    const o = c.source;
    return `| ${s.id} | ${s.label} | ${label.get(c.category) ?? c.category} | ${c.engine === "code" ? "code-drawn" : "pictures"} | ${o.origin}${o.inspiredBy ? ` (${o.inspiredBy})` : ""} | ${o.method} | ${o.licence} | ${o.attribution ?? ""} |`;
  });
  return `# Style provenance

Every style records where it came from and how it was built. This file is generated by \`npm run styles:provenance\` from \`styles/art/*.json\`; a test fails if it is out of date.

- **original**: designed here.
- **adopted-MIT**: code taken from an MIT-licensed project, with its notice kept in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
- **clean-room**: rebuilt from a written description of the behaviour only. Nothing is copied from sources under non-commercial, personal-use or unclear terms (their code, prompts, text, assets and films are never imported).

| id | name | category | pictures | origin | method | licence of the source | attribution |
|---|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}
