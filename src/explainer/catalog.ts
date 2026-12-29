/**
 * The 132 art styles are loaded live from the explainer-video repository.
 * Studio IDs and display names stay stable via style-map.json, while everything
 * else (palette, docs, demo paths, metadata) comes from the upstream repo.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ROOT } from "../lib/util.ts";
import type { FormatConfig, PersonalityPreset } from "../types.ts";
import { explainerRepoStatus, listRepoStyles, requireExplainerRoot, type RepoStyleRef } from "./repo.ts";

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
const HEX = /^#[0-9a-f]{6}$/i;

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

export function resolveStyleOptions(style: ArtStyle | null, defaults?: StyleOptions, project?: StyleOptions): StyleOptions {
  return {
    ...(style?.direction?.mode ? { mode: style.direction.mode } : {}),
    ...cleanStyleOptions(defaults),
    ...cleanStyleOptions(project),
  };
}

export interface CatalogSource {
  origin: "ours" | "hyperframes" | "inspired-by";
  inspiredBy?: string;
  method: "original" | "adopted-MIT" | "clean-room";
  licence: string;
  attribution?: string;
}
export interface CatalogMeta {
  category: string;
  tags: string[];
  engine: "code" | "images";
  source: CatalogSource;
}

export interface ArtStyle {
  id: string; label: string; blurb: string; formats: string[];
  imagePrompt: string;
  theme: FormatConfig["theme"];
  texture: "none" | "grain" | "paper" | "grid";
  motion: { camera: string; arrive: string; title: "blur-words" | "line-blur" | "word-ink" | "pop" | "slot"; transition: "cut" | "fade" | "wipe"; pace: "brisk" | "steady" | "gentle" | "tense" };
  swatch: string[];
  graphics?: "code";
  captionChunk?: number;
  targetSeconds?: [number, number];
  delivery?: { lengthScale?: number; sentencePause?: number; sceneTail?: number; wordsPerSecond?: number };
  defaults?: { kokoroVoice?: string; sfxProfile?: string; bgmTag?: string };
  /** Upstream explainer-video style slug (styles/<slug>/...). */
  explainerExample?: string;
  /** Upstream station (e.g. 02-viral-shorts). */
  station?: string;
  personalities?: PersonalityPreset[];
  personalityTraits?: string[];
  catalog?: CatalogMeta;
  direction?: {
    mode?: "dark" | "light";
    palette?: { dim?: string; grid?: string };
    fonts?: { caption: string; value: string; label: string };
    captionStyle?: "serif-fill" | "sans-fill" | "paper-card" | "arcade-outline";
    motif?: string;
    drawingNotes?: string;
    lock?: boolean;
  };
}
export interface StyleCategory { id: string; label: string; blurb: string }

interface StyleRename { repo: string; id: string; label: string }

function loadStyleMap(): StyleRename[] {
  const f = fileURLToPath(new URL("./style-map.json", import.meta.url));
  return JSON.parse(readFileSync(f, "utf8")) as StyleRename[];
}

function luminance(h: string) {
  const rgb = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return rgb.map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrastRatio(a: string, b: string) {
  const la = luminance(a) + 0.05, lb = luminance(b) + 0.05;
  return Math.max(la, lb) / Math.min(la, lb);
}
function shiftHex(hex: string, toward: "light" | "dark", step: number) {
  const ch = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const target = toward === "light" ? 255 : 0;
  const mix = ch.map(c => Math.round(c + (target - c) * step));
  return "#" + mix.map(c => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("");
}
function ensureContrast(hex: string, against: string, min: number) {
  if (contrastRatio(hex, against) >= min) return hex;
  const toward = luminance(against) > 0.4 ? "dark" : "light";
  let cur = hex;
  for (let i = 1; i <= 10; i++) {
    cur = shiftHex(hex, toward, i / 10);
    if (contrastRatio(cur, against) >= min) return cur;
  }
  return toward === "light" ? "#ffffff" : "#000000";
}

function buildPalette(rawPalette: string[]) {
  const clean = rawPalette.filter(x => HEX.test(x)).map(x => x.toLowerCase());
  const ground = clean[0] ?? "#0b0f17";
  const dark = luminance(ground) < 0.25;
  const others = clean.slice(1);
  const scored = [...others].sort((a, b) => contrastRatio(b, ground) - contrastRatio(a, ground));
  let accent = scored[0] ?? (dark ? "#38bdf8" : "#2563eb");
  let accent2 = scored[1] ?? (dark ? "#ffd166" : "#e11d48");
  if (accent === ground) accent = dark ? "#38bdf8" : "#2563eb";
  accent = ensureContrast(accent, ground, 3.8);
  accent2 = ensureContrast(accent2 === accent ? (dark ? "#ffd166" : "#0ea5e9") : accent2, ground, 3.1);
  const ink = dark ? "#f1f5f9" : "#111827";
  const dim = ensureContrast(dark ? "#94a3b8" : "#4b5563", ground, 4.5);
  const grid = dark ? "#243044" : "#d6d3cb";
  return { mode: dark ? "dark" as const : "light" as const, ground, ink, accent, accent2, dim, grid };
}

function fontsAndMotion(cat: string, id: string, mode: "dark" | "light") {
  if (cat === "product-launch") return {
    captionFont: "Inter", valueFont: "Archivo Black", labelFont: "JetBrains Mono",
    captionStyle: "sans-fill" as const, motif: "perspective-floor", texture: "none" as const,
    motion: { camera: "power2.out", arrive: "expo.out", title: "slot" as const, transition: "fade" as const, pace: "brisk" as const },
  };
  if (cat === "viral-shorts") return {
    captionFont: "Archivo Black", valueFont: "Oswald", labelFont: "Space Mono",
    captionStyle: id.includes("quote") || id.includes("receipt") ? "paper-card" as const : "sans-fill" as const,
    motif: mode === "light" ? "paper" : "dot-grid", texture: mode === "light" ? "paper" as const : "none" as const,
    motion: { camera: "power3.out", arrive: "back.out(1.6)", title: "pop" as const, transition: "cut" as const, pace: "brisk" as const },
  };
  if (cat === "ai-tech") return {
    captionFont: "Inter", valueFont: "IBM Plex Mono", labelFont: "JetBrains Mono",
    captionStyle: id.includes("terminal") || id.includes("hud") ? "arcade-outline" as const : "sans-fill" as const,
    motif: id.includes("terminal") ? "retro-desk" : "blueprint", texture: "grid" as const,
    motion: { camera: "power2.inOut", arrive: "expo.out", title: "line-blur" as const, transition: "cut" as const, pace: "steady" as const },
  };
  if (cat === "documentary") return {
    captionFont: "EB Garamond", valueFont: "Oswald", labelFont: "IBM Plex Mono",
    captionStyle: "serif-fill" as const, motif: mode === "light" ? "paper" : "plain", texture: "grain" as const,
    motion: { camera: "power1.inOut", arrive: "power3.out", title: "blur-words" as const, transition: "fade" as const, pace: "tense" as const },
  };
  if (cat === "finance-maps") return {
    captionFont: "Playfair Display", valueFont: "Oswald", labelFont: "IBM Plex Mono",
    captionStyle: mode === "light" ? "paper-card" as const : "serif-fill" as const,
    motif: mode === "light" ? "paper" : "blueprint", texture: mode === "light" ? "paper" as const : "none" as const,
    motion: { camera: "power2.inOut", arrive: "power3.out", title: "word-ink" as const, transition: "fade" as const, pace: "steady" as const },
  };
  if (cat === "science-3d") return {
    captionFont: "Inter", valueFont: "EB Garamond", labelFont: "IBM Plex Mono",
    captionStyle: "sans-fill" as const, motif: mode === "dark" ? "starfield" : "dot-grid", texture: "none" as const,
    motion: { camera: "sine.inOut", arrive: "power3.out", title: "blur-words" as const, transition: "fade" as const, pace: "steady" as const },
  };
  if (cat === "courses-books") return {
    captionFont: "Nunito", valueFont: "Playfair Display", labelFont: "IBM Plex Mono",
    captionStyle: mode === "light" ? "paper-card" as const : "serif-fill" as const,
    motif: mode === "dark" ? "chalkboard" : "paper", texture: mode === "light" ? "paper" as const : "grain" as const,
    motion: { camera: "power2.out", arrive: "back.out(1.4)", title: "word-ink" as const, transition: "cut" as const, pace: "steady" as const },
  };
  return {
    captionFont: "Montserrat", valueFont: "EB Garamond", labelFont: "Space Mono",
    captionStyle: id.includes("pitch") ? "paper-card" as const : id.includes("hud") ? "arcade-outline" as const : "serif-fill" as const,
    motif: id.includes("pitch") ? "match-pitch" : mode === "light" ? "paper" : "plain",
    texture: mode === "light" ? "paper" as const : "grain" as const,
    motion: { camera: "power2.inOut", arrive: "expo.out", title: "line-blur" as const, transition: "wipe" as const, pace: "steady" as const },
  };
}

function buildPersonalities(cat: string, label: string): { personalities: PersonalityPreset[]; traits: string[] } {
  const maxGreg: PersonalityPreset = {
    id: "max-greg-banter",
    label: "Max & Greg (Skeptical Duo)",
    blurb: "Fast-talking realist Max presses dry, witty engineer Greg for straight answers.",
    dynamicTone: `sharp conversational banter suited for ${label}, calling each other by name naturally at key pivots`,
    characters: [
      { name: "Max", role: "male", kokoroVoice: "am_adam", persona: "curious, skeptical friend who spots hype and asks blunt follow-ups" },
      { name: "Greg", role: "male", kokoroVoice: "bm_george", persona: "calm, dry-humored specialist who backs claims with numbers and specs" },
    ],
  };
  const categorySecond: Record<string, PersonalityPreset> = {
    "product-launch": { id: "maker-critic", label: "Chloe & Kai (Design vs Builder)", blurb: "Picky UX designer challenges an obsessive founder live during a launch teardown.", dynamicTone: "brisk product critique with razor-sharp demos and witty pushback", characters: [{ name: "Chloe", role: "female", kokoroVoice: "bf_emma", persona: "opinionated designer intolerant of fluff or slow workflows" }, { name: "Kai", role: "male", kokoroVoice: "am_michael", persona: "pragmatic builder excited to show real latency and polish wins" }] },
    "viral-shorts": { id: "deadpan-pair", label: "Ned & Quinn (Deadpan vs Hyped)", blurb: "Over-hyped trend chaser collides with deadpan fact-checker in fast short turns.", dynamicTone: "snappy comedic contrast with deadpan reality checks", characters: [{ name: "Quinn", role: "female", kokoroVoice: "af_bella", persona: "dramatic internet-native host hooked on viral numbers" }, { name: "Ned", role: "male", kokoroVoice: "bm_fable", persona: "dry deadpan realist who punctures hype in five words" }] },
    "ai-tech": { id: "systems-pair", label: "Aria & Devon (Benchmarks & Internals)", blurb: "Systems architect traces what actually happens in hardware while Devon tests edge cases.", dynamicTone: "nerdy deep-dive dialogue with concrete metrics and sharp reactions", characters: [{ name: "Devon", role: "male", kokoroVoice: "am_onyx", persona: "hands-on developer breaking abstractions with real benchmarks" }, { name: "Aria", role: "female", kokoroVoice: "af_sarah", persona: "lucid systems engineer explaining silicon and architecture intuitively" }] },
    "documentary": { id: "investigative-duo", label: "Mara & Vance (Reporter & Insider)", blurb: "Investigative reporter reconstructs the paper trail with a cautious whistleblower.", dynamicTone: "tense investigative cross-examination paced around evidence reveals", characters: [{ name: "Mara", role: "female", kokoroVoice: "af_bella", persona: "relentless investigative journalist pressing timestamps and receipts" }, { name: "Vance", role: "male", kokoroVoice: "bm_lewis", persona: "measured insider revealing quiet structural flaws" }] },
    "finance-maps": { id: "strategist-historian", label: "Sam & Arthur (Trader & Historian)", blurb: "Street strategist tracks incentive flows while an economic historian spots historical echoes.", dynamicTone: "analytical debate linking incentives, geography, and money trails", characters: [{ name: "Sam", role: "male", kokoroVoice: "am_puck", persona: "street-smart analyst chasing margins, incentives, and chokepoints" }, { name: "Arthur", role: "male", kokoroVoice: "bm_daniel", persona: "seasoned historian connecting centuries of trade and power shifts" }] },
    "science-3d": { id: "explorer-physicist", label: "Leo & Nova (Wonder vs Mechanism)", blurb: "Imaginative explorer pictures the scale while Nova unpacks the physical laws underneath.", dynamicTone: "curiosity-driven wonder grounded in crisp first-principles physics", characters: [{ name: "Leo", role: "male", kokoroVoice: "am_echo", persona: "imaginative visual thinker asking what happens at the extremes" }, { name: "Nova", role: "female", kokoroVoice: "af_nova", persona: "clear scientist translating physical forces and biology step by step" }] },
    "courses-books": { id: "socratic-coaches", label: "Elena & Marcus (Socratic Studio)", blurb: "Reflective mentor unpacks mental models with a restless practitioner testing every habit.", dynamicTone: "thoughtful Socratic dialogue with memorable analogies and gentle irony", characters: [{ name: "Marcus", role: "male", kokoroVoice: "am_puck", persona: "restless learner questioning common productivity clichés" }, { name: "Elena", role: "female", kokoroVoice: "af_heart", persona: "lucid essayist weaving philosophy and cognitive experiments smoothly" }] },
    "creative-brand": { id: "director-analyst", label: "Trent & Maya (Tactician & Craft Critic)", blurb: "Creative director and tactical analyst dissect positioning, rhythm, and composition live.", dynamicTone: "observant creative breakdown with kinetic callouts and sharp contrasts", characters: [{ name: "Maya", role: "female", kokoroVoice: "bf_alice", persona: "sharp creative critic noticing visual geometry and pacing" }, { name: "Trent", role: "male", kokoroVoice: "am_adam", persona: "tactical strategist breaking down positioning moves frame by frame" }] },
  };
  const soloEssay: PersonalityPreset = {
    id: "solo-distinct-host",
    label: "Solo Signature Narrator",
    blurb: "Single unmistakable host voice with a crisp editorial POV (zero robotic textbook tone).",
    dynamicTone: "direct solo commentary with strong hooks, rhetorical pivots, and vivid concrete details",
    characters: [{ name: "Narrator", role: "narrator", kokoroVoice: cat === "documentary" ? "bm_lewis" : cat === "product-launch" ? "bf_emma" : "af_heart", persona: "incisive solo storyteller who keeps every sentence taut and visual" }],
  };
  return {
    personalities: [maxGreg, categorySecond[cat] ?? categorySecond["ai-tech"], soloEssay],
    traits: ["Skeptical & punchy", "Dry engineering wit", "Investigative grit", "Fast startup urgency", "Socratic wonder", "Deadpan irony"],
  };
}

function formatsFor(cat: string): string[] {
  if (["documentary", "courses-books", "creative-brand"].includes(cat)) return ["explainer", "howto", "stickman-doc", "animated-story", "drama", "mythic"];
  if (["documentary", "finance-maps", "science-3d", "viral-shorts"].includes(cat)) return ["explainer", "howto", "stickman-doc", "animated-story"];
  return ["explainer", "howto", "stickman-doc"];
}

function buildArtStyle(ref: RepoStyleRef, mapped: StyleRename): ArtStyle {
  const meta = ref.meta;
  const cat = ref.category;
  const pal = buildPalette(Array.isArray(meta.palette) ? meta.palette : []);
  const fm = fontsAndMotion(cat, mapped.id, pal.mode);
  const { personalities, traits } = buildPersonalities(cat, mapped.label);
  return {
    id: mapped.id,
    label: mapped.label,
    blurb: String(meta.taglineEn || `${mapped.label} motion aesthetic built in deterministic code.`).replace(/\s+/g, " ").trim(),
    formats: formatsFor(cat),
    imagePrompt: `Deterministic ${meta.tech?.join(", ") || "Three.js and HiDPI Canvas"} visuals following ${mapped.label}`,
    theme: { ground: pal.ground, ink: pal.ink, accent: pal.accent, accent2: pal.accent2, font: fm.captionFont, captionStyle: fm.captionStyle },
    texture: fm.texture,
    motion: fm.motion,
    swatch: [pal.ground, pal.ink, pal.accent, pal.accent2],
    graphics: "code",
    explainerExample: ref.slug,
    station: ref.station,
    defaults: { kokoroVoice: personalities[0].characters[0].kokoroVoice ?? "am_adam", sfxProfile: cat, bgmTag: meta.bgm || "editorial_pulse" },
    personalities,
    personalityTraits: traits,
    catalog: {
      category: cat,
      tags: [...new Set([cat, ...(Array.isArray(meta.bestForEn) ? meta.bestForEn.slice(0, 3).map((x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")) : []), "threejs"])].filter(Boolean).slice(0, 6),
      engine: "code",
      source: {
        origin: "inspired-by",
        inspiredBy: `doorlessai/explainer-video (${ref.slug})`,
        method: "adopted-MIT",
        licence: "MIT",
        attribution: "Crazy Mei / doorlessai/explainer-video (MIT)",
      },
    },
    direction: {
      mode: pal.mode,
      palette: { dim: pal.dim, grid: pal.grid },
      fonts: { caption: fm.captionFont, value: fm.valueFont, label: fm.labelFont },
      captionStyle: fm.captionStyle,
      motif: fm.motif,
      lock: true,
      drawingNotes: `Follow the ${mapped.label} motion language: ${String(meta.taglineEn ?? "").trim()}. Tech: ${(meta.tech ?? []).join(", ")}.`,
    },
  };
}

let cache: { root: string; styles: ArtStyle[]; byId: Map<string, ArtStyle>; byRepo: Map<string, ArtStyle>; map: StyleRename[] } | null = null;

export function repoStyleMap(): StyleRename[] {
  return loadStyleMap();
}

export function loadRepoCatalog(force = false): { styles: ArtStyle[]; byId: Map<string, ArtStyle>; byRepo: Map<string, ArtStyle>; root: string } {
  const root = requireExplainerRoot();
  if (!force && cache && cache.root === root) return cache;
  const map = loadStyleMap();
  const byRepoSlug = new Map(map.map(m => [m.repo, m]));
  const refs = listRepoStyles(root);
  const styles: ArtStyle[] = [];
  const byId = new Map<string, ArtStyle>();
  const byRepo = new Map<string, ArtStyle>();
  for (const ref of refs) {
    const mapped = byRepoSlug.get(ref.slug);
    // A newer copy of the library can bring styles we have not named yet: leave them out, never fail the app.
    if (!mapped) continue;
    const st = buildArtStyle(ref, mapped);
    styles.push(st);
    byId.set(st.id, st);
    byRepo.set(ref.slug, st);
  }
  // Preserve catalog ordering by station then order from upstream metadata.
  const order = new Map(refs.map((r, i) => [r.slug, [r.station, Number(r.meta.order ?? i), i] as const]));
  styles.sort((a, b) => {
    const oa = order.get(a.explainerExample!)!, ob = order.get(b.explainerExample!)!;
    return String(oa[0]).localeCompare(String(ob[0])) || oa[1] - ob[1] || oa[2] - ob[2];
  });
  // Load first-class local HyperFrames & clean-room MIT styles from styles/art/*.json.
  const localDir = join(ROOT, "styles", "art");
  if (existsSync(localDir)) {
    const localFiles = readdirSync(localDir).filter(f => f.endsWith(".json")).sort();
    for (const f of localFiles) {
      const st = JSON.parse(readFileSync(join(localDir, f), "utf8")) as ArtStyle;
      if (byId.has(st.id)) throw new Error(`Duplicate style id "${st.id}" between explainer-video and styles/art/${f}`);
      styles.push(st);
      byId.set(st.id, st);
    }
  }
  cache = { root, styles, byId, byRepo, map };
  return cache;
}

/** Curated, battle-tested subset (max 20 per source) mixed across Film, SharkFrames, and Picture styles.
 *  All other style JSONs remain loadable via loadArtStyle(id) so existing videos never break. */
export const CURATED_MAX_PER_SOURCE = 20;
const CURATED_FILM_IDS = new Set([
  "storybook-paper-cutout", "subsea-cable-exploded", "vivid-flat-infographic", "deep-cosmos-voyager",
  "lost-harbor-cartography", "compound-ledger-curve", "islet-micro-anatomy", "painted-fable-stage",
  "colonnade-stone-walk", "bioluminescent-atp-cell", "retaining-wall-moments", "wave-search-visualizer",
  "keynote-bento-wall", "titanium-laptop-stage", "stomp-drum-typography", "noir-vault-diorama",
  "monochrome-noir-essay", "history-chalk-qa", "prism-vector-cosmos", "pitch-tactical-board",
]);
const CURATED_SEECODE_IDS = new Set([
  "sc-system-arch", "sc-api-gateway", "sc-rag-pipeline", "sc-transformer", "sc-agent-loop",
  "sc-microservices", "sc-http-lifecycle", "sc-git-graph", "sc-sequence-msg", "sc-er-diagram",
  "sc-vector-space", "sc-pipeline-dag", "sc-ci-cd-pipe", "sc-swimlane", "sc-flowchart",
  "sc-decision-tree", "sc-funnel-flow", "sc-cdn-edge", "sc-oauth-flow", "sc-threat-model",
]);

export function listCuratedArtStyles(formatId?: string): ArtStyle[] {
  const all = listArtStyles(formatId);
  const picked: ArtStyle[] = [];
  const counts = new Map<string, number>();
  for (const s of all) {
    const src = (s.catalog?.source?.inspiredBy || "original").split(" (")[0];
    if (src.includes("explainer-video") && !CURATED_FILM_IDS.has(s.id)) continue;
    if (src.includes("SeeCode") && !CURATED_SEECODE_IDS.has(s.id)) continue;
    const n = counts.get(src) ?? 0;
    if (n >= CURATED_MAX_PER_SOURCE) continue;
    counts.set(src, n + 1);
    picked.push(s);
  }
  return picked;
}

export function listArtStyles(formatId?: string): ArtStyle[] {
  const styles = loadRepoCatalog().styles;
  return formatId ? styles.filter(s => s.formats.includes(formatId)) : styles;
}
export function listCategories(): StyleCategory[] {
  return JSON.parse(readFileSync(join(ROOT, "styles", "categories.json"), "utf8")) as StyleCategory[];
}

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
  const cat = loadRepoCatalog();
  if (cat.byId.has(id)) return id;
  if (id in LEGACY_STYLE_ALIASES) return LEGACY_STYLE_ALIASES[id];
  // Also allow upstream repo slugs directly.
  const byRepo = cat.byRepo.get(id);
  if (byRepo) return byRepo.id;
  return id;
}

export function loadArtStyle(id: string): ArtStyle {
  const actual = resolveStyleId(id);
  const hit = loadRepoCatalog().byId.get(actual);
  if (!hit) throw new Error(`Unknown art style "${id}". Available: ${listArtStyles().slice(0, 12).map(s => s.id).join(", ")}…`);
  return hit;
}

export function validateCatalog(styles: ArtStyle[] = listArtStyles(), cats: StyleCategory[] = listCategories()): string[] {
  const problems: string[] = [];
  const catIds = new Set(cats.map(c => c.id));
  const ids = new Set<string>(), labels = new Set<string>();
  const rootStatus = explainerRepoStatus();
  if (!rootStatus.ready) problems.push(`explainer-video engine is not ready at ${rootStatus.root} (missing core/runtime/stage.js, styles/ or node_modules/three)`);
  for (const s of styles) {
    const where = `style "${s.id}"`;
    if (ids.has(s.id)) problems.push(`${where}: duplicate id`);
    ids.add(s.id);
    const normLabel = s.label.trim().toLowerCase();
    if (!normLabel) problems.push(`${where}: label is empty`);
    else if (labels.has(normLabel)) problems.push(`${where}: duplicate label "${s.label}"`);
    labels.add(normLabel);
    if (s.explainerExample && rootStatus.ready) {
      const base = join(rootStatus.root, "styles", s.explainerExample);
      if (!existsSync(join(base, "STYLE.md")) || !existsSync(join(base, "demo", "index.html")) || !existsSync(join(base, "style.json")))
        problems.push(`${where}: missing upstream styles/${s.explainerExample}/{style.json,STYLE.md,demo/index.html}`);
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
    if (src.method !== "clean-room" && /\b(NC|non-?commercial|personal)\b/i.test(src.licence)) problems.push(`${where}: a non-commercial or personal-use source can only be used clean-room`);
  }
  return problems;
}

export function provenanceMarkdown(styles: ArtStyle[] = listArtStyles(), cats: StyleCategory[] = listCategories()): string {
  const label = new Map(cats.map(c => [c.id, c.label]));
  const rows = styles.map(s => {
    const c = s.catalog!;
    const o = c.source;
    return `| ${s.id} | ${s.label} | ${label.get(c.category) ?? c.category} | ${c.engine === "code" ? "code-drawn" : "pictures"} | ${o.origin}${o.inspiredBy ? ` (${o.inspiredBy})` : ""} | ${o.method} | ${o.licence} | ${o.attribution ?? ""} |`;
  });
  return `# Style provenance

Every style records where it came from and how it was built. This file is generated by \`npm run styles:provenance\` from the live explainer-video catalog (styles loaded from \`$EXPLAINER_ROOT\` / \`~/.cache/doorlessai/explainer-video\`); a test fails if it is out of date.

- **original**: designed here.
- **adopted-MIT**: upstream MIT-licensed explainer-video style used through the wrapper, with its notice kept in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
- **clean-room**: rebuilt from a written description of the behaviour only. Nothing is copied from sources under non-commercial, personal-use or unclear terms.

| id | name | category | pictures | origin | method | licence of the source | attribution |
|---|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}
