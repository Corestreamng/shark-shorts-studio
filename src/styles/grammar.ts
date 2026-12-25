/**
 * Style Grammar Registry: decouples a style's reusable artistic language (palette, ground polarity,
 * fonts, stroke/surface finish, motion & transition grammar, caption zone) from the reference demo's
 * concrete story nouns/props (e.g. transformer cubes, brass token buckets, DNA helices).
 *
 * Works deterministically across all 244 styles (132 Explainer + 108 HyperFrames code + 4 image styles)
 * with zero extra LLM calls.
 */
import type { ArtStyle } from "../styles.ts";
import { readRepoStyleDoc, repoStyle, explainerRoot } from "../explainer/repo.ts";
import { existsSync, readFileSync } from "node:fs";

export interface StyleGrammar {
  styleId: string;
  label: string;
  /** Reusable artistic medium (no demo story nouns). */
  medium: string;
  mode: "dark" | "light";
  palette: { ground: string; ink: string; accent: string; accent2: string; dim: string; grid: string };
  typography: { headingFont: string; bodyFont: string; monoFont: string; weightScale: string };
  craft: { strokeWidth: string; cornerRadius: string; texture: string; lighting: string };
  finish: string[];
  motionLanguage: string;
  transitionGrammar: string;
  captionZone: "top" | "bottom";
  /** Reference demo nouns/phrases that MUST NOT be drawn unless the user's topic/notes ask for them. */
  bannedDemoNouns: string[];
  /** Technical render hint (Three.js vs HiDPI Canvas2D/SVG vs image). */
  renderStack: "threejs" | "canvas2d-svg" | "image";
}

const HEX6 = /^#[0-9a-f]{6}$/i;

function rgb(h: string): [number, number, number] {
  const c = HEX6.test(h) ? h : "#0b0f17";
  return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number];
}
export function hexLuminance(h: string): number {
  return rgb(h)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}
export function colorDistance(a: string, b: string): number {
  const ra = rgb(a), rb = rgb(b);
  return Math.sqrt((ra[0] - rb[0]) ** 2 + (ra[1] - rb[1]) ** 2 + (ra[2] - rb[2]) ** 2);
}

/** Words describing universal visual/editorial craft — NEVER banned as demo nouns. */
const ART_AND_STOP_WORDS = new Set([
  // stop / structural words
  "a", "an", "the", "and", "or", "but", "of", "in", "on", "at", "to", "for", "with", "from", "by", "as", "into",
  "over", "under", "through", "between", "around", "vs", "via", "per", "step", "steps", "that", "this", "these",
  "those", "its", "their", "your", "our", "is", "are", "was", "were", "be", "been", "being", "has", "have", "had",
  "showing", "shows", "show", "drawn", "draw", "visual", "visualized", "visualizes", "visualizing", "style", "look",
  "video", "scene", "scenes", "frame", "frames", "world", "shot", "shots", "mode", "pack", "kit", "rig", "set",
  "animated", "animation", "motion", "kinetic", "dynamic", "smooth", "clean", "crisp", "sharp", "bold", "thin",
  "thick", "soft", "warm", "cool", "cold", "hot", "dark", "light", "bright", "muted", "deep", "pale", "rich",
  "flat", "real", "true", "full", "half", "high", "low", "wide", "tall", "small", "tiny", "big", "large", "short",
  "long", "fast", "slow", "rapid", "calm", "tense", "steady", "gentle", "subtle", "minimal", "modern", "classic",
  "retro", "vintage", "editorial", "technical", "scientific", "textbook", "grade", "inspired", "cleanroom", "room",
  "explainer", "story", "stories", "history", "historical", "science", "data", "fact", "facts", "idea", "ideas",
  // universal art / diagram / filmmaking primitives (allowed in ANY topic)
  "grid", "line", "lines", "linework", "stroke", "strokes", "dot", "dots", "dash", "dashed", "curve", "curves",
  "axis", "axes", "plot", "chart", "charts", "graph", "graphs", "bar", "bars", "ring", "rings", "circle", "circles",
  "arc", "arcs", "arrow", "arrows", "vector", "vectors", "path", "paths", "node", "nodes", "edge", "edges",
  "box", "boxes", "card", "cards", "panel", "panels", "layer", "layers", "layered", "stack", "stacked", "slab",
  "tier", "tiers", "plate", "plates", "sheet", "sheets", "page", "pages", "paper", "parchment", "ivory", "cream",
  "chalk", "chalkboard", "slate", "obsidian", "charcoal", "ink", "paint", "wash", "watercolor", "gouache", "pencil",
  "pastel", "sketch", "cutaway", "section", "cross", "blueprint", "schematic", "diagram", "diagrams", "map", "maps",
  "atlas", "timeline", "route", "routes", "border", "borders", "label", "labels", "labeled", "labelled", "tag", "tags",
  "chip", "chips", "badge", "badges", "pill", "pills", "counter", "counters", "meter", "meters", "dial", "dials",
  "gauge", "gauges", "scale", "scales", "ruler", "index", "pin", "pins", "leader", "callout", "callouts", "legend",
  "caption", "captions", "title", "titles", "header", "heading", "serif", "sans", "mono", "font", "fonts", "type",
  "typography", "text", "number", "numbers", "word", "words", "glow", "glowing", "halo", "bloom", "rim", "shadow",
  "shadows", "bevel", "bevels", "beveled", "grain", "texture", "textured", "noise", "halftone", "stipple", "hatch",
  "crosshatch", "mesh", "gradient", "glass", "matte", "glossy", "metallic", "metal", "brass", "copper", "gold",
  "silver", "iron", "wood", "stone", "marble", "fabric", "canvas", "svg", "three", "threejs", "webgl", "hidpi",
  "pbr", "shader", "shaders", "isometric", "perspective", "orbit", "orbital", "camera", "zoom", "pan", "push", "pull",
  "fade", "wipe", "cut", "dissolve", "slide", "flow", "pulse", "drift", "float", "floating", "rotate", "rotating",
  "spin", "tick", "drop", "dropping", "fall", "falling", "rise", "rising", "split", "reveal", "focus", "highlight",
  "ratio", "ratios", "timing", "phase", "phases", "state", "states", "open", "closed", "active", "idle", "slot",
  "slots", "frame", "layout", "bento", "border", "outline", "fill", "color", "colour", "palette", "hue", "tone",
  "tones", "contrast", "accent", "ground", "backdrop", "horizon", "floor", "wall", "window", "screen", "display",
  "hud", "ui", "icon", "icons", "symbol", "symbols", "silhouette", "silhouettes", "shape", "shapes", "form", "forms",
  "geometry", "geometric", "abstract", "depth", "studio", "lighting", "spotlight", "ambient", "neon", "pastel",
  "monochrome", "sepia", "ochre", "amber", "teal", "coral", "cyan", "navy", "indigo", "cobalt", "emerald", "crimson",
  "oxblood", "burgundy", "violet", "purple", "blue", "red", "green", "yellow", "orange", "black", "white", "grey",
  "gray", "translucent", "transparent", "opaque", "organic", "mechanical", "architectural", "editorial", "cinema",
  "cinematic", "film", "documentary", "broadcast", "dossier", "journal", "notebook", "field", "craft", "hand",
  "handdrawn", "drawn", "code", "deterministic", "entirely", "language", "visuals", "cleanly", "signal", "signals",
  "surface", "structure", "detail", "details", "object", "objects", "subject", "part", "parts", "body", "head",
  "hand", "figure", "figures", "stick", "character", "person", "people", "human", "humans", "room", "door", "city",
  "house", "road", "bridge", "water", "sky", "star", "stars", "starfield", "sun", "moon", "fire", "cloud", "clouds",
  "book", "letter", "stamp", "card", "desk", "table", "clock", "bell", "wheel", "gear", "gears", "chain", "pipe",
  "tube", "wave", "waves", "particle", "particles", "dot", "orb", "cube", "block", "beam", "rays", "spark",
  // repo & category identifiers (not content nouns)
  "doorlessai", "explainer", "anatomy", "anima", "seecode", "factory", "statechart", "teardown", "stickman",
  "hyperframes", "mit", "wheresryan22", "garinmckayl", "aryanutkarsh", "airsuphq", "elvarofficial", "kevintngo",
  "cursor", "plugins", "pstack", "heygen", "com", "ai", "tech", "3d", "2d", "hd",
]);

/** Curated demo-signature bans keyed by upstream slug fragment or studio style id fragment. */
const DEMO_SIGNATURES: [RegExp, string[]][] = [
  [/llm|transformer|neural-matrix|attention/i, [
    "transformer", "attention head", "self-attention", "token embedding", "embeddings", "softmax",
    "weight matrix", "matrix panels", "column vectors", "vertical spines", "receding spines",
    "random decimals", "llm", "logits", "kv cache", "qkv", "positional encoding",
  ]],
  [/token-bucket/i, ["token bucket", "brass tokens", "token discs", "overflow valve", "rate limiting", "rate limit", "slotted glass cylinder"]],
  [/cache-layers/i, ["l1 cache", "l2 cache", "cold-disk", "memory tiers", "cache hit", "cache miss"]],
  [/conn-pool/i, ["database pool", "connection pool", "queued connections", "manifold slots", "request balls"]],
  [/gear-train/i, ["event-loop", "tooth ratios", "pitch-circle", "scheduler gear"]],
  [/valve-gate/i, ["circuit breaker", "half-open state", "pressure valve"]],
  [/cell-cutaway/i, ["organelles", "bilayer", "lipid bilayer", "membrane cross-section"]],
  [/gene-helix/i, ["dna strand", "base pairs", "messenger rna", "mrna", "polymerase", "double helix"]],
  [/immune-defense/i, ["antibodies", "macrophages", "immune cell", "cell defenders"]],
  [/metabolic-loop/i, ["enzyme-catalyzed", "biochemical reaction", "atp counter", "substrate dots"]],
  [/organ-plate/i, ["anatomical tissue", "organ plate"]],
  [/receptor-lock/i, ["ligand", "receptor", "docking schematic", "membrane receptor"]],
  [/ancient-architecture|colonnade|temple/i, ["colonnade", "doric temple", "acropolis", "marble temple"]],
  [/nautical|ship|hull|submarine/i, ["cutaway hull", "keel", "ballast tank", "submarine hull"]],
  [/geopolitic|shipping-lane/i, ["shipping lanes", "strait of hormuz", "chokepoint"]],
  [/stock|candlestick|ticker/i, ["candlestick chart", "stock ticker", "bull market", "bear market"]],
  [/gpu|silicon|wafer|chip/i, ["gpu die", "silicon wafer", "transistor array", "tensor core"]],
  [/satellite|orbital|rocket/i, ["orbital satellite", "rocket nozzle", "launch pad"]],
  [/quantum|qubit|bloch/i, ["bloch sphere", "qubit", "superposition sphere"]],
  [/compiler|ast|parser|seecode/i, ["abstract syntax tree", "ast node", "bytecode stack", "garbage collector"]],
  [/kubernetes|docker|container|pod/i, ["kubernetes pod", "docker container", "ingress controller"]],
  [/teardown/i, ["pcb teardown", "motherboard trace", "exploded iphone"]],
  [/factory-skill|conveyor/i, ["assembly conveyor", "factory robot arm", "forklift pallet"]],
];

/** Multi-word concrete noun phrases commonly leaked from upstream STYLE.md / drawingNotes. */
const PHRASE_LEAK_RE = /\b(weight matrix|matrix panels|column vectors|vertical spines|attention heads?|token buckets?|brass tokens?|token discs?|slotted glass cylinder|overflow valves?|memory tiers?|cold[- ]disk|database pools?|request balls?|event[- ]loop|circuit breakers?|pressure valves?|lipid bilayer|base pairs?|messenger rna|double helix|immune cells?|atp counters?|substrate dots?|membrane receptor|ligand docking|shipping lanes?|stock ticker|silicon wafer|tensor cores?|bloch sphere|abstract syntax tree|assembly conveyor|cutaway hull)\b/gi;

function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9-]+/g, "").replace(/^-|-$/g, "");
}
function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("es") && !w.endsWith("aes")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** Check if a topic/notes string explicitly mentions a candidate phrase or token. */
function topicAllows(phrase: string, topicTokens: Set<string>, topicLower: string): boolean {
  const clean = phrase.toLowerCase().trim();
  if (!clean) return true;
  if (topicLower.includes(clean)) return true;
  const words = clean.split(/[\s-]+/).map(normWord).filter(w => w.length >= 3);
  if (!words.length) return true;
  // If ALL meaningful words of the phrase appear in the topic, allow it.
  if (words.every(w => topicTokens.has(w) || topicTokens.has(stem(w)))) return true;
  return false;
}

function buildTopicTokens(topicText: string): { tokens: Set<string>; lower: string } {
  const lower = topicText.toLowerCase();
  const tokens = new Set<string>();
  for (const raw of lower.split(/[^a-z0-9]+/)) {
    if (raw.length >= 2) {
      tokens.add(raw);
      tokens.add(stem(raw));
    }
  }
  return { tokens, lower };
}

function extractDomainTerms(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PHRASE_LEAK_RE)) out.push(m[1].toLowerCase());
  // Extract distinctive hyphenated / camel / capitalized technical nouns from slug or notes
  const cleaned = text.replace(/[^a-zA-Z0-9\s-]/g, " ");
  for (const raw of cleaned.split(/\s+/)) {
    const w = normWord(raw);
    if (w.length < 4) continue;
    if (/^\d+$/.test(w)) continue;
    if (ART_AND_STOP_WORDS.has(w) || ART_AND_STOP_WORDS.has(stem(w))) continue;
    // Skip plain adverbs / gerunds / adjectives unlikely to be props
    if (/(ly|ness|ment|able|ible|tion|sion|ful|less|ous|ive|ing|ed)$/.test(w) && w.length > 5) continue;
    out.push(w);
  }
  return [...new Set(out)];
}

/** Pull safe non-subject artistic craft cues from a style's metadata and STYLE.md (if present). */
function extractCraftAndStack(style: ArtStyle): { renderStack: StyleGrammar["renderStack"]; finish: string[]; craft: StyleGrammar["craft"] } {
  let renderStack: StyleGrammar["renderStack"] = style.graphics === "code" ? "canvas2d-svg" : "image";
  const finish: string[] = [];
  const texMap: Record<string, string> = {
    none: "clean crisp vector/digital surface",
    grain: "subtle film grain overlay",
    paper: "warm matte paper grain texture",
    grid: "fine hairline technical grid backdrop",
  };
  const texture = texMap[style.texture] ?? "clean surface";
  const mode = style.direction?.mode ?? (hexLuminance(style.theme.ground) < 0.25 ? "dark" : "light");
  let lighting = mode === "dark" ? "high-contrast soft rim glow on dark ground" : "even diffuse studio lighting on light ground";
  let strokeWidth = "2-3px structural lines, 1-1.5px quiet guides";
  let cornerRadius = style.catalog?.category === "viral-shorts" ? "8-12px crisp cards" : "4-8px restrained geometry";

  if (style.explainerExample) {
    try {
      const ref = repoStyle(explainerRoot(), style.explainerExample);
      if (ref) {
        const metaTech = Array.isArray(ref.meta?.tech) ? ref.meta.tech.join(" ") : "";
        let demoText = "";
        if (existsSync(ref.demoPath)) {
          demoText = readFileSync(ref.demoPath, "utf8").slice(0, 6000);
        }
        if (/\bTHREE\b|three\.js|three-helpers|physical-world/i.test(metaTech + " " + demoText)) {
          renderStack = "threejs";
          lighting = mode === "dark" ? "physical studio PBR rim + key lighting on dark stage" : "soft key + hemisphere PBR studio lighting";
        }
        const doc = readRepoStyleDoc(style.explainerExample, explainerRoot());
        if (doc) {
          if (/hairline|1px|thin rule/i.test(doc)) { strokeWidth = "1-1.5px hairline rules, 2-3px hero edges"; finish.push("hairline ruled dividers"); }
          if (/halftone|risograph|stipple/i.test(doc)) finish.push("halftone / stipple shading texture");
          if (/serif/i.test(doc)) finish.push("refined serif display headings");
          if (/glass|frost|blur/i.test(doc)) finish.push("subtle frosted translucent surface panels");
          if (/blueprint|drafting|cad/i.test(doc)) finish.push("technical drafting lines and leader callouts");
          if (/isometric|axonometric/i.test(doc)) finish.push("consistent isometric / axonometric projection");
          if (/cutaway|exploded/i.test(doc)) finish.push("clean cutaway depth layering");
          if (/chalk|slate|blackboard/i.test(doc)) finish.push("chalk-on-slate matte linework");
          if (/watercolor|ink wash|parchment|archival/i.test(doc)) finish.push("archival ink & warm wash atmosphere");
          if (/neon|glow|bloom/i.test(doc)) finish.push("restrained single-accent luminous glow");
        }
      }
    } catch { /* upstream repo may not be bootstrapped in minimal unit-test environments */ }
  }
  const dn = style.direction?.drawingNotes ?? "";
  if (/bevel/i.test(dn)) finish.push("crisp beveled edges");
  if (/leader/i.test(dn)) finish.push("thin leader callout lines");
  if (/cutaway/i.test(dn)) finish.push("clean cutaway layering");
  if (/isometric/i.test(dn)) finish.push("isometric perspective angle");
  if (/billboard|poster|editorial/i.test(dn)) finish.push("strong editorial typographic hierarchy");
  if (style.texture !== "none") finish.push(texture);
  if (!finish.length) finish.push(mode === "dark" ? "crisp contrast on calm dark ground" : "calm matte light ground with crisp ink");
  return { renderStack, finish: [...new Set(finish)], craft: { strokeWidth, cornerRadius, texture, lighting } };
}

function transitionGrammarFor(style: ArtStyle): string {
  const tr = style.motion?.transition ?? "fade";
  const pace = style.motion?.pace ?? "steady";
  const cam = style.motion?.camera ?? "power2.inOut";
  if (tr === "cut") return `crisp motivated match-cuts with ${cam} motion continuity (${pace} pace) — never jarring blank gaps`;
  if (tr === "wipe") return `clean directional wipe / mask handoffs matching camera flow with ${cam} easing (${pace} pace)`;
  return `smooth cross-dissolve / camera push-in handoffs with ${cam} easing (${pace} pace) — preserve palette & lighting across cuts`;
}

function defaultGrammar(topicText = ""): StyleGrammar {
  return {
    styleId: "default",
    label: "Editorial Diagram",
    medium: "clean minimalist editorial diagram",
    mode: "dark",
    palette: { ground: "#0b0f17", ink: "#f1f5f9", accent: "#4cc9ff", accent2: "#ffd166", dim: "#94a3b8", grid: "#243044" },
    typography: { headingFont: "Inter", bodyFont: "Inter", monoFont: "IBM Plex Mono", weightScale: "heading 700, body 500, label 600 UPPERCASE" },
    craft: { strokeWidth: "2-3px structural, 1-1.5px guides", cornerRadius: "6px", texture: "clean surface", lighting: "high-contrast dark stage" },
    finish: ["clean crisp linework", "generous negative space"],
    motionLanguage: "steady power2.inOut camera drift with crisp draw-on strokes",
    transitionGrammar: "smooth cross-dissolve handoffs",
    captionZone: "bottom",
    bannedDemoNouns: topicText ? [] : [],
    renderStack: "canvas2d-svg",
  };
}

/**
 * Extract the reusable StyleGrammar for ANY of the 244 styles.
 * Pass `topicText` (topic + notes + optional narration) so any noun legitimately requested by the user
 * is automatically removed from `bannedDemoNouns`.
 */
export function extractStyleGrammar(style: ArtStyle | null | undefined, topicText = ""): StyleGrammar {
  if (!style) return defaultGrammar(topicText);
  const mode: "dark" | "light" = style.direction?.mode ?? (hexLuminance(style.theme.ground) < 0.25 ? "dark" : "light");
  const dark = mode === "dark";
  const palette = {
    ground: HEX6.test(style.theme.ground) ? style.theme.ground.toLowerCase() : dark ? "#0b0f17" : "#f4f1ea",
    ink: HEX6.test(style.theme.ink) ? style.theme.ink.toLowerCase() : dark ? "#f1f5f9" : "#151921",
    accent: HEX6.test(style.theme.accent) ? style.theme.accent.toLowerCase() : dark ? "#4cc9ff" : "#2563eb",
    accent2: HEX6.test(style.theme.accent2) ? style.theme.accent2.toLowerCase() : dark ? "#ffd166" : "#d97706",
    dim: style.direction?.palette?.dim && HEX6.test(style.direction.palette.dim) ? style.direction.palette.dim.toLowerCase() : dark ? "#94a3b8" : "#5c6670",
    grid: style.direction?.palette?.grid && HEX6.test(style.direction.palette.grid) ? style.direction.palette.grid.toLowerCase() : dark ? "#243044" : "#d6d3cb",
  };
  const headingFont = style.direction?.fonts?.value ?? style.theme.font ?? "Inter";
  const bodyFont = style.direction?.fonts?.caption ?? style.theme.font ?? "Inter";
  const monoFont = style.direction?.fonts?.label ?? "IBM Plex Mono";
  const capStyle = style.direction?.captionStyle ?? style.theme.captionStyle;
  const captionZone: "top" | "bottom" = capStyle === "serif-fill" || capStyle === "sans-fill" ? "top" : "bottom";
  const { renderStack, finish, craft } = extractCraftAndStack(style);

  // Collect banned reference-demo nouns from slug + inspiredBy + blurb + drawingNotes
  const slugSources = [style.id, style.explainerExample ?? "", style.catalog?.inspiredBy ?? ""].join(" ");
  const textSources = [style.blurb, style.direction?.drawingNotes ?? ""].join(" ");
  const candidates = new Set<string>();
  for (const [re, nouns] of DEMO_SIGNATURES) {
    if (re.test(slugSources) || re.test(textSources)) {
      for (const n of nouns) candidates.add(n.toLowerCase());
    }
  }
  for (const m of textSources.matchAll(PHRASE_LEAK_RE)) candidates.add(m[1].toLowerCase());
  // Add distinctive single nouns from the upstream demo slug (after stripping style-family prefixes)
  const slugParts = (style.explainerExample || style.catalog?.inspiredBy || "")
    .replace(/^[^/]+\//, "")
    .replace(/[()]/g, " ")
    .split(/[\s/_-]+/)
    .map(normWord)
    .filter(w => w.length >= 4 && !/^\d+$/.test(w) && !ART_AND_STOP_WORDS.has(w) && !ART_AND_STOP_WORDS.has(stem(w)));
  for (const p of slugParts) candidates.add(p);
  // Add concrete subject nouns leaked from the style's own blurb (only when not generic art words)
  if (!style.explainerExample) {
    for (const term of extractDomainTerms(style.blurb)) candidates.add(term);
  }
  // Remove anything the user's topic/notes explicitly asks for!
  const { tokens, lower } = buildTopicTokens(topicText);
  const bannedDemoNouns = [...candidates].filter(phrase => !topicAllows(phrase, tokens, lower)).sort();

  const medium = `${mode} ${style.texture === "paper" ? "matte paper " : style.texture === "grain" ? "film-grain " : style.texture === "grid" ? "technical grid " : ""}${renderStack === "threejs" ? "3D studio visual" : renderStack === "image" ? "illustrated editorial frame" : "crisp code-drawn diagram/film"} (${style.label})`;
  return {
    styleId: style.id,
    label: style.label,
    medium,
    mode,
    palette,
    typography: {
      headingFont,
      bodyFont,
      monoFont,
      weightScale: "headings 700-800, body 500-600, labels 600 UPPERCASE",
    },
    craft,
    finish,
    motionLanguage: `camera ${style.motion?.camera ?? "power2.inOut"}, entrances ${style.motion?.arrive ?? "expo.out"}, pace ${style.motion?.pace ?? "steady"}`,
    transitionGrammar: transitionGrammarFor(style),
    captionZone,
    bannedDemoNouns,
    renderStack,
  };
}

/** Concise Style Grammar prompt block for script writers, film generators, and image generators. */
export function styleGrammarBrief(g: StyleGrammar): string {
  const banLine = g.bannedDemoNouns.length
    ? `\nDO NOT COPY REFERENCE DEMO OBJECTS/NOUNS (unless the user's topic or story explicitly calls for them): ${g.bannedDemoNouns.slice(0, 18).join(", ")}.`
    : "";
  return [
    `STYLE GRAMMAR — KEEP UNBROKEN ACROSS 100% OF THE VIDEO ("${g.label}"):`,
    `- Medium: ${g.medium}.`,
    `- Palette (${g.mode} ground): ground ${g.palette.ground}, ink ${g.palette.ink}, primary accent ${g.palette.accent}, secondary accent ${g.palette.accent2}, dim labels ${g.palette.dim}, quiet grid ${g.palette.grid}.`,
    `- Typography: headings "${g.typography.headingFont}", body/captions "${g.typography.bodyFont}", labels "${g.typography.monoFont}" (${g.typography.weightScale}).`,
    `- Craft & finish: ${g.finish.join("; ")}; strokes ${g.craft.strokeWidth}; corners ${g.craft.cornerRadius}; lighting: ${g.craft.lighting}.`,
    `- Motion & flow: ${g.motionLanguage}; transitions: ${g.transitionGrammar}.`,
    `- Caption zone: ${g.captionZone.toUpperCase()} band (never place badges or labels over captions).`,
    `CRITICAL RULE: Keep this EXACT palette, font pairing, texture, lighting, and craft from shot 1 through the last shot — NEVER switch visual style mid-video. At the same time, DRAW ONLY the real people, places, artifacts, actions, or mechanisms required by each shot's facts or story.${banLine}`,
  ].join("\n");
}

/** Frozen CSS token block injected identically into every per-scene graphic so isolated LLM calls cannot drift. */
export function styleLockSheet(g: StyleGrammar): string {
  return `STYLE LOCK SHEET (frozen across every scene — zero drift allowed):
--ground: ${g.palette.ground}; --ink: ${g.palette.ink}; --accent: ${g.palette.accent}; --accent2: ${g.palette.accent2}; --dim: ${g.palette.dim}; --grid: ${g.palette.grid};
Fonts: ONLY class="serif" (${g.typography.headingFont}) and class="mono" (${g.typography.monoFont}).
Ground polarity: ${g.mode.toUpperCase()} (NEVER flip to ${g.mode === "dark" ? "white/light" : "black/dark"} ground).
Finish: ${g.finish.join("; ")}; strokes: ${g.craft.strokeWidth}; lighting: ${g.craft.lighting}.
Transitions: ${g.transitionGrammar}.
${g.bannedDemoNouns.length ? `BANNED DEMO PROPS (do NOT draw or label): ${g.bannedDemoNouns.slice(0, 16).join(", ")}.` : ""}`;
}

/** Check whether a raw hex color is reasonably consistent with the locked ground polarity. */
export function isGroundPolarityMatch(hex: string, mode: "dark" | "light"): boolean {
  if (!HEX6.test(hex)) return true;
  const l = hexLuminance(hex);
  return mode === "dark" ? l <= 0.3 : l >= 0.45;
}
