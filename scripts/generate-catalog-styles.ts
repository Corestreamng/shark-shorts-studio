/**
 * Generates the 112 first-class HyperFrames & clean-room MIT style definitions
 * into `styles/art/*.json` covering:
 * - 15 classic heygen-com/hyperframes looks (Apache-2.0 engine)
 * - 20 doorlessai/stickman-video-director styles (A1–A10 + B1–B10, MIT + CC0-1.0 SFX)
 * - 6 elvarofficial/teardown styles (MIT + CC0-1.0 SFX)
 * - 6 wheresryan22/anatomy styles (MIT)
 * - 6 AirsupHQ/factory-skill styles (MIT)
 * - 45 Aryanutkarsh/SeeCode diagram-type styles (MIT)
 * - 8 Garinmckayl/anima biology/medical schematic styles (MIT)
 * - 6 kevintngo/statechart-art & cursor/plugins/pstack formal statechart styles (MIT)
 *
 * Every style carries clean-room drawing notes, unique id/label, one of the 8 studio
 * categories, and an explicit licence/provenance record safe for commercial use.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../src/lib/util.ts";

interface Spec {
  id: string;
  label: string;
  blurb: string;
  category: "product-launch" | "viral-shorts" | "ai-tech" | "documentary" | "finance-maps" | "science-3d" | "courses-books" | "creative-brand";
  engine: "code" | "images";
  formats?: string[];
  tags: string[];
  mode: "dark" | "light";
  ground: string;
  ink: string;
  accent: string;
  accent2: string;
  font?: string;
  labelFont?: string;
  captionStyle?: string;
  drawingNotes: string;
  origin: "ours" | "hyperframes" | "inspired-by";
  inspiredBy?: string;
  method: "original" | "adopted-MIT" | "clean-room";
  licence: string;
  attribution?: string;
}

const DEFAULT_FORMATS = ["explainer", "howto", "stickman-doc"];

function toStyle(s: Spec) {
  return {
    id: s.id,
    label: s.label,
    blurb: s.blurb,
    formats: s.formats ?? DEFAULT_FORMATS,
    imagePrompt: s.engine === "code"
      ? `Drawn entirely in code: ${s.label} visual language with SVG/Canvas/Three.js, animated cleanly.`
      : `${s.label} editorial art direction, cohesive palette ${s.ground}/${s.ink}/${s.accent}, clean composition.`,
    theme: {
      ground: s.ground,
      ink: s.ink,
      accent: s.accent,
      accent2: s.accent2,
      font: s.font ?? (s.mode === "dark" ? "Inter" : "Oswald"),
      captionStyle: s.captionStyle ?? (s.mode === "dark" ? "bar" : "bar-light"),
    },
    texture: s.mode === "dark" ? "grain" : "paper",
    motion: {
      camera: "power2.inOut",
      arrive: "expo.out",
      title: "line-blur",
      transition: "fade",
      pace: "steady",
    },
    swatch: [s.ground, s.ink, s.accent, s.accent2],
    graphics: s.engine,
    direction: {
      mode: s.mode,
      palette: {
        dim: s.mode === "dark" ? "#8b98a8" : "#5c6670",
        grid: s.mode === "dark" ? "#1d2734" : "#d8d3c8",
      },
      fonts: {
        caption: "Inter",
        value: s.font ?? "Oswald",
        label: s.labelFont ?? "IBM Plex Mono",
      },
      captionStyle: s.mode === "dark" ? "sans-fill" : "paper-card",
      motif: s.id,
      lock: true,
      drawingNotes: s.drawingNotes,
    },
    catalog: {
      category: s.category,
      tags: [...new Set([...s.tags, "hyperframes"])],
      engine: s.engine,
      source: {
        origin: s.origin,
        ...(s.inspiredBy ? { inspiredBy: s.inspiredBy } : {}),
        method: s.method,
        licence: s.licence,
        attribution: s.attribution ?? "",
      },
    },
  };
}

const HF = {
  origin: "hyperframes" as const,
  method: "original" as const,
  licence: "Apache-2.0 (HyperFrames engine); style definitions original to Shark Shorts Studio",
  attribution: "Shark Shorts Studio / HyperFrames (Apache-2.0)",
};

const STICK = (code: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `doorlessai/stickman-video-director (${code})`,
  method: "clean-room" as const,
  licence: "MIT (code) · CC0-1.0 (SFX subset)",
  attribution: "Clean-room style inspired by doorlessai/stickman-video-director (MIT)",
});

const TEARDOWN = (name: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `elvarofficial/teardown (${name})`,
  method: "clean-room" as const,
  licence: "MIT (code) · CC0-1.0 (sfx/samples/)",
  attribution: "Clean-room style inspired by elvarofficial/teardown (MIT)",
});

const ANATOMY = (name: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `wheresryan22/anatomy (${name})`,
  method: "clean-room" as const,
  licence: "MIT",
  attribution: "Clean-room style inspired by wheresryan22/anatomy (MIT)",
});

const FACTORY = (name: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `AirsupHQ/factory-skill (${name})`,
  method: "clean-room" as const,
  licence: "MIT",
  attribution: "Clean-room style inspired by AirsupHQ/factory-skill (MIT)",
});

const SEECODE = (name: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `Aryanutkarsh/SeeCode (${name})`,
  method: "clean-room" as const,
  licence: "MIT",
  attribution: "Clean-room style inspired by Aryanutkarsh/SeeCode (MIT)",
});

const ANIMA = (name: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `Garinmckayl/anima (${name})`,
  method: "clean-room" as const,
  licence: "MIT",
  attribution: "Clean-room style inspired by Garinmckayl/anima (MIT)",
});

const STATECHART = (name: string) => ({
  origin: "inspired-by" as const,
  inspiredBy: `kevintngo/statechart-art & cursor/plugins/pstack (${name})`,
  method: "clean-room" as const,
  licence: "MIT",
  attribution: "Clean-room style inspired by kevintngo/statechart-art & cursor/plugins/pstack (MIT)",
});

const SPECS: Spec[] = [
  // ── 15 Classic HyperFrames styles ─────────────────────────────────────────
  { id: "blueprint", label: "Blueprint Draft", blurb: "Engineering-drawing look: pale linework on a blue grid, dimension lines and amber highlights.", category: "science-3d", engine: "code", tags: ["blueprint", "engineering", "technical"], mode: "dark", ground: "#0b2a4a", ink: "#dff3ff", accent: "#ffd166", accent2: "#5fd0ff", font: "Oswald", drawingNotes: "Draw crisp pale-cyan technical linework on a blue drafting grid with dimension arrows and one amber focal highlight.", ...HF },
  { id: "bold-poster", label: "Bold Poster", blurb: "High-impact graphic poster typography with thick framing rules and saturated spot accents.", category: "viral-shorts", engine: "code", tags: ["poster", "typography", "bold"], mode: "light", ground: "#f7f1e3", ink: "#121212", accent: "#e63946", accent2: "#1d3557", font: "Archivo Black", drawingNotes: "Chunky editorial poster blocks, oversized uppercase headlines, sharp black borders, and energetic wipes.", ...HF },
  { id: "chalkboard", label: "Chalkboard Lecture", blurb: "Hand-lettered white and yellow chalk diagrams sketched over a dusty slate board.", category: "courses-books", engine: "code", tags: ["chalk", "education", "lecture"], mode: "dark", ground: "#1f3028", ink: "#f2f0e6", accent: "#f4d35e", accent2: "#9fd8cb", font: "EB Garamond", drawingNotes: "Dusty slate green ground with chalk-stroke arrows, circled callouts, hand-drawn underlines, and slow sketch reveals.", ...HF },
  { id: "cinematic-drama", label: "Cinematic Drama", blurb: "Moody widescreen-inspired contrast, subtle film grain, and serif storytelling subtitles.", category: "creative-brand", engine: "images", formats: ["drama", "mythic", "animated-story", "explainer"], tags: ["cinema", "drama", "moody"], mode: "dark", ground: "#0c0d10", ink: "#f1ede4", accent: "#d49b4b", accent2: "#4d7ea8", font: "Playfair Display", drawingNotes: "Rich theatrical chiaroscuro lighting, gentle Ken Burns drift, amber key highlights, and restrained serif captions.", ...HF },
  { id: "clean-tech", label: "Clean Tech", blurb: "Bright minimalist SaaS aesthetic with crisp cards, soft elevation, and sky-blue indicators.", category: "product-launch", engine: "code", tags: ["saas", "minimal", "modern"], mode: "light", ground: "#f8fafc", ink: "#0f172a", accent: "#2563eb", accent2: "#0ea5e9", font: "Inter", drawingNotes: "Airy white cards, 1px slate hairlines, clean progress pills, and smooth easing transitions.", ...HF },
  { id: "data-dashboard", label: "Data Dashboard", blurb: "Executive dark analytics layout with KPI tiles, animated sparklines, and status badges.", category: "finance-maps", engine: "code", tags: ["dashboard", "analytics", "kpi"], mode: "dark", ground: "#0b1120", ink: "#e2e8f0", accent: "#22d3ee", accent2: "#34d399", font: "Inter", labelFont: "JetBrains Mono", drawingNotes: "Grid of metric cards, monospace tick labels, animated bar/line reveals, and delta callout pills.", ...HF },
  { id: "kinetic-type", label: "Kinetic Type", blurb: "Fast rhythmic typography built for high-retention hooks and punchy spoken statements.", category: "viral-shorts", engine: "code", tags: ["kinetic", "typography", "hook"], mode: "dark", ground: "#101012", ink: "#ffffff", accent: "#ff5a36", accent2: "#ffe66d", font: "Archivo Black", drawingNotes: "Oversized word-by-word punch reveals, crisp baseline shifts, high-contrast color flips on beat drops.", ...HF },
  { id: "night-lab", label: "Night Lab", blurb: "Deep charcoal laboratory aesthetic with luminous cyan/emerald diagram lines and readouts.", category: "ai-tech", engine: "code", tags: ["lab", "science", "glow"], mode: "dark", ground: "#070b12", ink: "#e6f4f1", accent: "#3ddc97", accent2: "#4cc9ff", font: "Montserrat", labelFont: "IBM Plex Mono", drawingNotes: "Obsidian grid background with glowing vector curves, crisp telemetry labels, and restrained optical bloom.", ...HF },
  { id: "painterly", label: "Painterly Story", blurb: "Warm textured brush-and-wash visuals suited for mythic tales, fables, and essays.", category: "creative-brand", engine: "images", formats: ["mythic", "animated-story", "drama", "explainer"], tags: ["painterly", "warm", "illustration"], mode: "light", ground: "#f3eadc", ink: "#2a2118", accent: "#b85d3b", accent2: "#3d6e70", font: "EB Garamond", drawingNotes: "Gouache and watercolor washes, soft vignette edges, gentle cross-fades, and literary caption styling.", ...HF },
  { id: "paper-stickman", label: "Paper Stickman", blurb: "Crisp black-ink stick figures on warm cream paper with playful sticky-note callouts.", category: "courses-books", engine: "code", tags: ["stickman", "paper", "sketch"], mode: "light", ground: "#faf6ee", ink: "#1b1b1e", accent: "#e76f51", accent2: "#2a9d8f", font: "Poppins", drawingNotes: "Minimalist ink stick figures on subtly textured cream paper with expressive poses and hand-drawn arrows.", ...HF },
  { id: "photo-real", label: "Photo Documentary", blurb: "Editorial photographic look with restrained lower-thirds and clean documentary pacing.", category: "documentary", engine: "images", formats: ["explainer", "documentary", "howto", "drama"], tags: ["photo", "editorial", "documentary"], mode: "dark", ground: "#0f1012", ink: "#f5f5f4", accent: "#e3a857", accent2: "#9ca3af", font: "Inter", drawingNotes: "Full-bleed photographic frames with subtle parallax zoom, thin amber accent bars, and crisp lower-third labels.", ...HF },
  { id: "picture-book", label: "Picture Book", blurb: "Rounded storybook framing with soft pastel grounds and friendly narrative captions.", category: "courses-books", engine: "images", formats: ["animated-story", "mythic", "explainer"], tags: ["storybook", "friendly", "illustration"], mode: "light", ground: "#fff9f0", ink: "#2d2a32", accent: "#f28482", accent2: "#84a59d", font: "Nunito", drawingNotes: "Soft rounded panels, storybook margins, gentle page-turn cross-dissolves, and legible warm serif/rounded type.", ...HF },
  { id: "risograph", label: "Risograph Print", blurb: "Two-tone halftone print texture with slightly offset ink layers and bold indie energy.", category: "creative-brand", engine: "code", tags: ["risograph", "halftone", "print"], mode: "light", ground: "#f5f0e6", ink: "#1f2b5e", accent: "#ff48b0", accent2: "#00a95c", font: "Oswald", drawingNotes: "Simulated duotone misregistration, halftone dot patterns, bold indie zine grids, and playful stamp reveals.", ...HF },
  { id: "terminal-crt", label: "Terminal CRT", blurb: "Retro phosphor command-line aesthetic with crisp monospace logs and subtle scanlines.", category: "ai-tech", engine: "code", tags: ["terminal", "cli", "retro"], mode: "dark", ground: "#050d08", ink: "#9ef0b0", accent: "#22c55e", accent2: "#facc15", font: "Space Mono", labelFont: "JetBrains Mono", drawingNotes: "Phosphor green monospace output, subtle CRT scanline overlay, blinking cursor reveals, and window chrome.", ...HF },
  { id: "whiteboard", label: "Whiteboard Marker", blurb: "Dry-erase marker strokes drawn live over a bright glossy whiteboard surface.", category: "courses-books", engine: "code", tags: ["whiteboard", "marker", "explainer"], mode: "light", ground: "#fcfdff", ink: "#1e293b", accent: "#ef4444", accent2: "#3b82f6", font: "Poppins", drawingNotes: "Live SVG stroke-dashoffset marker drawings in charcoal, red, and blue over a crisp clean whiteboard.", ...HF },

  // ── 20 doorlessai/stickman-video-director styles (A1–A10 + B1–B10) ────────
  { id: "stick-ink-classic", label: "Classic Ink Stick", blurb: "Pure black-ink stickman storyteller on off-white card stock with expressive gesture timing.", category: "courses-books", engine: "code", tags: ["stickman", "ink", "minimal"], mode: "light", ground: "#f9f7f2", ink: "#151515", accent: "#e63946", accent2: "#457b9d", drawingNotes: "Clean vector stick figures with expressive shoulder/arm pivots, minimal props, and punchy red emphasis circles.", ...STICK("A1") },
  { id: "stick-cozy-pastel", label: "Cozy Pastel Stick", blurb: "Soft illustrated pastel backgrounds paired with friendly rounded stick characters.", category: "courses-books", engine: "images", tags: ["stickman", "pastel", "cozy"], mode: "light", ground: "#fdf6ec", ink: "#332e3c", accent: "#e07a5f", accent2: "#81b29a", drawingNotes: "Warm storybook pastel backdrops, soft vignette lighting, and gentle bouncy character entrances.", ...STICK("A2") },
  { id: "stick-noir-silhouette", label: "Noir Silhouette Stick", blurb: "High-contrast silhouette figures against moody rainy streetlamp gradients.", category: "documentary", engine: "images", tags: ["stickman", "noir", "silhouette"], mode: "dark", ground: "#0f1116", ink: "#eaeaea", accent: "#f4a261", accent2: "#4ea8de", drawingNotes: "Stark black silhouettes rim-lit by amber streetlamps, diagonal rain lines, and slow suspenseful pans.", ...STICK("A3") },
  { id: "stick-comic-panel", label: "Graphic Novel Stick", blurb: "Dynamic comic-strip gutters, halftone shading, and energetic action speech bubbles.", category: "viral-shorts", engine: "images", tags: ["stickman", "comic", "panels"], mode: "light", ground: "#fffdf5", ink: "#111111", accent: "#ff595e", accent2: "#1982c4", drawingNotes: "Bold black panel gutters, speed lines, halftone dot corners, and crisp comic speech callouts.", ...STICK("A4") },
  { id: "stick-neon-synth", label: "Neon Synth Stick", blurb: "Glowing cyan-and-magenta wire stick figures moving across a synthwave grid floor.", category: "viral-shorts", engine: "code", tags: ["stickman", "neon", "synthwave"], mode: "dark", ground: "#0a0618", ink: "#f0f7ff", accent: "#ff2a85", accent2: "#00f5d4", drawingNotes: "Perspective neon grid horizon, glowing articulated stick limbs, and rhythmic beat-synced pops.", ...STICK("A5") },
  { id: "stick-newsroom-sketch", label: "Newsroom Sketch", blurb: "Editorial ink cartoonist look on newsprint grey with highlighter marker emphasis.", category: "documentary", engine: "code", tags: ["stickman", "editorial", "newsprint"], mode: "light", ground: "#ebe8e1", ink: "#1c1c1e", accent: "#facc15", accent2: "#dc2626", drawingNotes: "Aged newsprint ground, satirical ink linework, bright yellow highlighter swipes, and date stamps.", ...STICK("A6") },
  { id: "stick-historical-sepia", label: "Sepia Chronicle Stick", blurb: "Vintage parchment stick-figure battle and history scenes drawn with dip-pen flair.", category: "documentary", engine: "images", tags: ["stickman", "history", "parchment"], mode: "light", ground: "#efe2c6", ink: "#33261a", accent: "#9b2226", accent2: "#6c584c", drawingNotes: "Warm parchment fiber texture, sepia ink strokes, crimson route arrows, and era banner ribbons.", ...STICK("A7") },
  { id: "stick-office-satire", label: "Office Satire Stick", blurb: "Deadpan corporate whiteboard comedy with sticky notes, mugs, and awkward chart drops.", category: "viral-shorts", engine: "code", tags: ["stickman", "satire", "workplace"], mode: "light", ground: "#f4f6f8", ink: "#1e242b", accent: "#f97316", accent2: "#2563eb", drawingNotes: "Minimal cubicle props, exaggerated eyebrow expressions, sarcastic sticky-note pop-ins, and snappy cuts.", ...STICK("A8") },
  { id: "stick-cyber-dossier", label: "Cyber Dossier Stick", blurb: "Classified dark-mode briefing with stick operatives, redaction bars, and laser pointers.", category: "ai-tech", engine: "code", tags: ["stickman", "cyber", "briefing"], mode: "dark", ground: "#0b0f14", ink: "#dbeafe", accent: "#38bdf8", accent2: "#f43f5e", drawingNotes: "Dark tactical HUD framing, clean white stick silhouettes, animated redaction strips, and dashed callouts.", ...STICK("A9") },
  { id: "stick-myth-woodcut", label: "Mythic Woodcut Stick", blurb: "Carved linocut-style silhouettes telling ancient legends with gold-leaf accents.", category: "creative-brand", engine: "images", tags: ["stickman", "woodcut", "myth"], mode: "dark", ground: "#181412", ink: "#f3ead8", accent: "#d4af37", accent2: "#b55239", drawingNotes: "Block-print texture, dramatic woodcut borders, antique gold accent rays, and measured storytelling pace.", ...STICK("A10") },
  { id: "stick-code-chalk", label: "Code Chalk Stick", blurb: "Procedural chalk stick figures drawn stroke-by-stroke on a slate classroom board.", category: "courses-books", engine: "code", tags: ["stickman", "chalk", "autopilot"], mode: "dark", ground: "#1c2b24", ink: "#f3f1e9", accent: "#ffd166", accent2: "#72efdd", drawingNotes: "Pure-code stroke-animated stick figures and diagrams on dusty green slate with chalk arrow connectors.", ...STICK("B1") },
  { id: "stick-code-blueprint", label: "Code Blueprint Stick", blurb: "Technical drafting stick operator pointing at labeled isometric machine schematics.", category: "science-3d", engine: "code", tags: ["stickman", "blueprint", "autopilot"], mode: "dark", ground: "#0a2540", ink: "#e0f2fe", accent: "#fbbf24", accent2: "#38bdf8", drawingNotes: "Pure-code drafting grid, cyan stick pointer rig, live dimension lines, and monospace annotations.", ...STICK("B2") },
  { id: "stick-code-finance", label: "Code Finance Stick", blurb: "Stick narrator reacting live beside rising compound curves, ledgers, and balance scales.", category: "finance-maps", engine: "code", tags: ["stickman", "finance", "autopilot"], mode: "light", ground: "#f7f9f7", ink: "#122620", accent: "#16a34a", accent2: "#dc2626", drawingNotes: "Clean ledger paper aesthetic, animated green/red chart bars, expressive stick presenter gestures.", ...STICK("B3") },
  { id: "stick-code-terminal", label: "Code Terminal Stick", blurb: "ASCII-friendly monospace stickman debugging live code traces and architecture flows.", category: "ai-tech", engine: "code", tags: ["stickman", "terminal", "autopilot"], mode: "dark", ground: "#090d0b", ink: "#86efac", accent: "#4ade80", accent2: "#60a5fa", drawingNotes: "Dark terminal chrome, monospace callouts, blinking caret, and clean stick figure pointing at diff blocks.", ...STICK("B4") },
  { id: "stick-code-arcade", label: "Code Pixel Arcade", blurb: "Crisp 8-bit inspired stick hero jumping across retro HUD progress meters and scorecards.", category: "viral-shorts", engine: "code", tags: ["stickman", "pixel", "arcade"], mode: "dark", ground: "#131326", ink: "#f8fafc", accent: "#facc15", accent2: "#f472b6", drawingNotes: "Pixel-grid corners, crisp stepped motion timing, arcade HP/score meters, and bright retro palettes.", ...STICK("B5") },
  { id: "stick-code-kraft", label: "Code Kraft Cardboard", blurb: "Tactile brown kraft-paper backdrop with bold black-marker stick characters and tape strips.", category: "creative-brand", engine: "code", tags: ["stickman", "kraft", "handmade"], mode: "light", ground: "#d6b892", ink: "#1f1914", accent: "#c1121f", accent2: "#1d3557", drawingNotes: "Warm fibrous kraft paper, masking-tape corners, thick felt-tip marker lines, and playful jitter.", ...STICK("B6") },
  { id: "stick-code-slate", label: "Code Slate Briefing", blurb: "Modern cool-grey presenter board with crisp flat stick figures and numbered step cards.", category: "product-launch", engine: "code", tags: ["stickman", "slate", "steps"], mode: "dark", ground: "#111827", ink: "#f9fafb", accent: "#3b82f6", accent2: "#22d3ee", drawingNotes: "Clean modern UI step cards, smooth stick-arm pointers, subtle progress timeline across the top.", ...STICK("B7") },
  { id: "stick-code-coral", label: "Code Coral Explainer", blurb: "Energetic cream-and-coral pop explainer with snappy stickman transitions and bold badges.", category: "viral-shorts", engine: "code", tags: ["stickman", "coral", "pop"], mode: "light", ground: "#fff5f0", ink: "#241917", accent: "#ff5c39", accent2: "#00b4d8", drawingNotes: "Rounded pop badges, bouncy scale-in stick poses, vibrant coral accents, and tight punchy pacing.", ...STICK("B8") },
  { id: "stick-code-whiteboard", label: "Code Whiteboard Stroke", blurb: "Zero-API procedural whiteboard animation where every stick stroke draws itself live.", category: "courses-books", engine: "code", tags: ["stickman", "whiteboard", "stroke"], mode: "light", ground: "#ffffff", ink: "#111827", accent: "#e11d48", accent2: "#2563eb", drawingNotes: "Continuous SVG path-reveal drawing effect with crisp marker tips, clean whiteboard whitespace, and smooth flow.", ...STICK("B9") },
  { id: "stick-code-map", label: "Code Atlas Stick", blurb: "Stick explorer tracing animated trade routes, borders, and pin drops across clean vector maps.", category: "finance-maps", engine: "code", tags: ["stickman", "map", "atlas"], mode: "light", ground: "#eef3f7", ink: "#1e293b", accent: "#0284c7", accent2: "#f59e0b", drawingNotes: "Minimal vector map contours, dashed curved travel arcs, animated location pins, and stick explorer marker.", ...STICK("B10") },

  // ── 6 elvarofficial/teardown styles (MIT + CC0-1.0 SFX) ───────────────────
  { id: "teardown-exploded-iso", label: "Exploded Machine View", blurb: "3D-inspired exploded mechanical layers separating cleanly to reveal internal assemblies.", category: "science-3d", engine: "code", tags: ["teardown", "exploded", "3d"], mode: "dark", ground: "#0d131a", ink: "#e6edf3", accent: "#ff7b00", accent2: "#38bdf8", drawingNotes: "Isometric stacked assembly layers drifting apart along vertical axis with thin leader lines and part numbers.", ...TEARDOWN("exploded-assembly") },
  { id: "teardown-gauge-cluster", label: "Live Gauge Telemetry", blurb: "Analog dials, needle sweeps, and RPM readouts tied smoothly to simulated machine state.", category: "science-3d", engine: "code", tags: ["teardown", "gauges", "telemetry"], mode: "dark", ground: "#0a0e12", ink: "#f1f5f9", accent: "#f59e0b", accent2: "#10b981", drawingNotes: "Machined metallic dial bezels, crisp tick marks, smoothly damped needles, and monospace live readouts.", ...TEARDOWN("gauge-cluster") },
  { id: "teardown-thermal-cutaway", label: "Thermal Flow Cutaway", blurb: "Cross-section heat-transfer visualization blending cool blues into hot amber/crimson zones.", category: "science-3d", engine: "code", tags: ["teardown", "thermal", "cutaway"], mode: "dark", ground: "#090b10", ink: "#e5e7eb", accent: "#ef4444", accent2: "#3b82f6", drawingNotes: "Thermal gradient ramps inside clean housing silhouettes, animated convection arrows, and temp scale bar.", ...TEARDOWN("thermal-cutaway") },
  { id: "teardown-kinematic-rig", label: "Kinematic Linkage Rig", blurb: "Precision mechanical linkages, pistons, and rotating cams animated with exact motion arcs.", category: "science-3d", engine: "code", tags: ["teardown", "kinematics", "mechanics"], mode: "light", ground: "#eef1f4", ink: "#17202a", accent: "#d97706", accent2: "#0284c7", drawingNotes: "Drafting-studio background, metallic linkage arms, pivot pin joints, dashed motion loci, and angle arcs.", ...TEARDOWN("kinematic-rig") },
  { id: "teardown-fluid-loop", label: "Fluid Valve Loop", blurb: "Pressurized pipework, animated fluid particles, and valve state gates in dark blueprint.", category: "science-3d", engine: "code", tags: ["teardown", "fluid", "pipes"], mode: "dark", ground: "#0a1622", ink: "#e0f2fe", accent: "#06b6d4", accent2: "#f97316", drawingNotes: "Rounded isometric pipe conduits, moving flow beads scaled by velocity, pressure valve indicators.", ...TEARDOWN("fluid-loop") },
  { id: "teardown-pcb-xray", label: "Hardware PCB X-Ray", blurb: "Layered circuit-board teardown revealing copper traces, IC packages, and signal pulses.", category: "ai-tech", engine: "code", tags: ["teardown", "pcb", "hardware"], mode: "dark", ground: "#07140f", ink: "#d1fae5", accent: "#10b981", accent2: "#fbbf24", drawingNotes: "Deep solder-mask green board, glowing gold pads, animated trace pulses, and callout tags for key chips.", ...TEARDOWN("pcb-xray") },

  // ── 6 wheresryan22/anatomy styles (MIT) ───────────────────────────────────
  { id: "anatomy-token-bucket", label: "Token Bucket Rig", blurb: "Rate-limiting visualized as physical brass tokens dropping into a slotted glass cylinder.", category: "ai-tech", engine: "code", tags: ["anatomy", "rate-limit", "isometric"], mode: "light", ground: "#f5f3ee", ink: "#1e242b", accent: "#d97706", accent2: "#2563eb", drawingNotes: "Warm technical isometric cutaway with crisp glass cylinder, animated falling token discs, and overflow valve.", ...ANATOMY("token-bucket") },
  { id: "anatomy-conn-pool", label: "Connection Pool Manifold", blurb: "Database pools depicted as machined manifolds routing glowing request balls cleanly.", category: "ai-tech", engine: "code", tags: ["anatomy", "database", "pool"], mode: "light", ground: "#f2f4f7", ink: "#101828", accent: "#0d9488", accent2: "#ea580c", drawingNotes: "Isometric brass/slate manifold slots showing active, idle, and queued connections with clean slot meters.", ...ANATOMY("connection-pool") },
  { id: "anatomy-cache-layers", label: "Cache Tier Stack", blurb: "Layered isometric memory tiers showing fast L1/L2 hits vs slow cold-disk fetches.", category: "ai-tech", engine: "code", tags: ["anatomy", "cache", "layers"], mode: "dark", ground: "#0f141c", ink: "#e6edf3", accent: "#38bdf8", accent2: "#22c55e", drawingNotes: "Floating stacked isometric plates spaced by latency, rapid bright hit arcs, and timing badge counters.", ...ANATOMY("cache-hierarchy") },
  { id: "anatomy-valve-gate", label: "Control Valve Schematic", blurb: "Backend circuit breakers and retries drawn as tactile spring-loaded pressure valves.", category: "science-3d", engine: "code", tags: ["anatomy", "valve", "schematic"], mode: "light", ground: "#f7f5f0", ink: "#222222", accent: "#dc2626", accent2: "#16a34a", drawingNotes: "Mechanical cross-section valve with clear open/half-open/closed states and pressure gauge indicator.", ...ANATOMY("control-valve") },
  { id: "anatomy-dial-meter", label: "Mechanical Dial Diagram", blurb: "Crisp isometric dial indicators illustrating quotas, throughput, and backpressure.", category: "product-launch", engine: "code", tags: ["anatomy", "dial", "meter"], mode: "light", ground: "#fafafa", ink: "#18181b", accent: "#6366f1", accent2: "#f59e0b", drawingNotes: "Precision studio lighting feel, clean SVG bevels, rotating dial hands, and thin callout leaders.", ...ANATOMY("dial-meter") },
  { id: "anatomy-gear-train", label: "Synchronized Gear Train", blurb: "Interlocking gears mapping algorithmic ratios, schedulers, and event-loop cadence.", category: "science-3d", engine: "code", tags: ["anatomy", "gears", "ratios"], mode: "dark", ground: "#11161d", ink: "#f1f5f9", accent: "#fbbf24", accent2: "#60a5fa", drawingNotes: "Mathematically meshed SVG gears rotating at true tooth ratios with crisp pitch-circle guides.", ...ANATOMY("gear-train") },

  // ── 6 AirsupHQ/factory-skill styles (MIT) ─────────────────────────────────
  { id: "factory-tilt-shift", label: "Tilt-Shift Assembly", blurb: "Miniature isometric factory floor with moving workpieces and soft depth-of-field bands.", category: "science-3d", engine: "code", tags: ["factory", "isometric", "simulation"], mode: "light", ground: "#e8edf2", ink: "#1e293b", accent: "#f97316", accent2: "#0ea5e9", drawingNotes: "Bright industrial miniature aesthetic, isometric conveyor stations, animated work-in-progress crates.", ...FACTORY("tilt-shift-line") },
  { id: "factory-bottleneck", label: "Bottleneck Radar Floor", blurb: "Production line view highlighting constrained stations with pulsing amber queue stacks.", category: "finance-maps", engine: "code", tags: ["factory", "bottleneck", "ops"], mode: "dark", ground: "#0f151e", ink: "#e2e8f0", accent: "#f59e0b", accent2: "#ef4444", drawingNotes: "Clean dark floor layout with green flowing stations, pulsing red/amber bottleneck queues, and cycle HUD.", ...FACTORY("bottleneck-radar") },
  { id: "factory-kanban-flow", label: "Kanban Flow Floor", blurb: "Work cells connected by pull-signal kanban cards sliding smoothly across lanes.", category: "product-launch", engine: "code", tags: ["factory", "kanban", "lean"], mode: "light", ground: "#f8fafc", ink: "#0f172a", accent: "#10b981", accent2: "#6366f1", drawingNotes: "Clean swimlane layout, physicalized pull tokens, WIP limit meters, and throughput sparkline footer.", ...FACTORY("kanban-flow") },
  { id: "factory-robot-cell", label: "Robotic Cell Diorama", blurb: "Precision articulated robot arms transferring parts cleanly between CNC stations.", category: "science-3d", engine: "code", tags: ["factory", "robotics", "diorama"], mode: "dark", ground: "#10141a", ink: "#f3f4f6", accent: "#38bdf8", accent2: "#f97316", drawingNotes: "Two-tone safety yellow/orange articulated arm segments, radial swing zone arcs, and station status LEDs.", ...FACTORY("robot-cell") },
  { id: "factory-warehouse-grid", label: "Warehouse Routing Grid", blurb: "Top-down fulfillment center with autonomous carts navigating optimal pick paths.", category: "finance-maps", engine: "code", tags: ["factory", "logistics", "routing"], mode: "light", ground: "#f1f5f9", ink: "#0f172a", accent: "#2563eb", accent2: "#16a34a", drawingNotes: "Top-down rack aisle grid, glowing optimal path lines, smooth moving cart dots, and order queue badge.", ...FACTORY("warehouse-routing") },
  { id: "factory-takt-pulse", label: "Takt-Time Pulse Board", blurb: "Synchronized heartbeat timeline comparing station cycle times against target takt rhythm.", category: "finance-maps", engine: "code", tags: ["factory", "takt", "metrics"], mode: "dark", ground: "#0c1219", ink: "#e6edf3", accent: "#22d3ee", accent2: "#f43f5e", drawingNotes: "Clean horizontal bar/pulse board with a dashed takt-time threshold line and animated beat marker.", ...FACTORY("takt-pulse") },

  // ── 45 Aryanutkarsh/SeeCode diagram-type styles (MIT) ─────────────────────
  ...[
    ["sc-system-arch", "System Architecture", "Layered microservices and API boxes linked by animated request traces.", "ai-tech"],
    ["sc-microservices", "Microservice Mesh", "Color-coded service cluster diagram with live traffic pulse lines.", "ai-tech"],
    ["sc-cloud-infra", "Cloud Topology", "Region, VPC, and subnet boundaries with managed cloud service nodes.", "ai-tech"],
    ["sc-network-map", "Network Topology", "Routers, switches, and firewall hops animated with packet markers.", "ai-tech"],
    ["sc-deployment", "Deployment Map", "Container pods, load balancers, and node pools laid out cleanly.", "ai-tech"],
    ["sc-api-gateway", "API Gateway Flow", "Edge ingress routing paths fanning out to auth and backend services.", "ai-tech"],
    ["sc-event-bus", "Event Bus Stream", "Producer-to-consumer pub/sub lanes with sliding message envelopes.", "ai-tech"],
    ["sc-cdn-edge", "Edge CDN Map", "Global edge cache POP nodes routing misses back to origin.", "finance-maps"],
    ["sc-load-balance", "Load Balancer Fan", "Traffic splitter animating round-robin and weighted server health.", "ai-tech"],
    ["sc-serverless", "Serverless Pipeline", "Trigger-to-function execution steps with cold/warm duration badges.", "ai-tech"],
    ["sc-flowchart", "Clean Flowchart", "Rounded decision diamonds and crisp orthogonal process connectors.", "courses-books"],
    ["sc-swimlane", "Cross-Team Swimlane", "Parallel responsibility lanes showing clean handoffs between roles.", "product-launch"],
    ["sc-decision-tree", "Decision Tree", "Branching yes/no paths with active outcome path highlighting.", "courses-books"],
    ["sc-pipeline-dag", "Pipeline DAG", "Directed acyclic task graph with parallel fan-out and join bars.", "ai-tech"],
    ["sc-workflow-map", "Workflow Automation", "Trigger-condition-action chain with clean step status pills.", "product-launch"],
    ["sc-lifecycle", "Asset Lifecycle", "Circular stage ring tracking transitions from creation to archive.", "courses-books"],
    ["sc-funnel-flow", "Conversion Funnel", "Tapered stage bands showing drop-off percentages at every step.", "finance-maps"],
    ["sc-value-stream", "Value Stream Map", "End-to-end delivery stages separating active work from wait time.", "finance-maps"],
    ["sc-er-diagram", "Entity Relationship", "Relational table cards linked by crisp crow's-foot cardinality lines.", "ai-tech"],
    ["sc-schema-map", "Database Schema", "Typed column cards showing primary/foreign keys and index tags.", "ai-tech"],
    ["sc-data-lineage", "Data Lineage Graph", "Source-to-warehouse column lineage flowing left-to-right cleanly.", "finance-maps"],
    ["sc-data-lake", "Lakehouse Tiers", "Bronze, silver, and gold zone bands showing refinement transforms.", "ai-tech"],
    ["sc-index-btree", "B-Tree Index Walk", "Balanced search tree highlighting key comparisons down to the leaf.", "ai-tech"],
    ["sc-shard-ring", "Consistent Hash Ring", "Circular keyspace ring with node partitions and virtual tokens.", "ai-tech"],
    ["sc-vector-space", "Vector Embedding Map", "Semantic dot clusters inside a clean 2D coordinate projection.", "ai-tech"],
    ["sc-sequence-msg", "Sequence Diagram", "Vertical lifelines with timed synchronous and async message arrows.", "ai-tech"],
    ["sc-concurrency", "Concurrency Lanes", "Multi-threaded execution lanes highlighting locks and race windows.", "ai-tech"],
    ["sc-async-queue", "Async Job Queue", "FIFO message buffer bridging fast producers and worker consumers.", "ai-tech"],
    ["sc-websocket", "Realtime Socket Loop", "Bidirectional persistent channel pulsing frames between client and host.", "ai-tech"],
    ["sc-http-lifecycle", "HTTP Request Walk", "DNS, TLS, headers, and response stream laid out on a timeline.", "ai-tech"],
    ["sc-cron-timeline", "Schedule Timeline", "Parallel cron slots and retry backoff intervals on a time axis.", "product-launch"],
    ["sc-neural-net", "Neural Layer Graph", "Input, hidden, and output neuron layers with weighted pulse lines.", "ai-tech"],
    ["sc-transformer", "Attention Block Map", "Encoder-decoder residual blocks with multi-head attention arcs.", "ai-tech"],
    ["sc-rag-pipeline", "RAG Retrieval Flow", "Chunk, embed, search, and synthesize stages linked left to right.", "ai-tech"],
    ["sc-agent-loop", "Agent Tool Loop", "Plan, act, observe, and verify cycle with clean tool callout badges.", "ai-tech"],
    ["sc-ml-lifecycle", "ML Training Loop", "Dataset, train, evaluate, and deploy ring with metric callouts.", "ai-tech"],
    ["sc-git-graph", "Git Branch Graph", "Color-coded commit rails illustrating branch, rebase, and merge.", "ai-tech"],
    ["sc-call-graph", "Function Call Graph", "Hierarchical execution tree highlighting hot call paths.", "ai-tech"],
    ["sc-dependency-map", "Module Dependencies", "Clean package dependency web flagging circular imports in coral.", "ai-tech"],
    ["sc-ast-tree", "Syntax AST Tree", "Compact parsed syntax tree nodes with highlighted sub-expressions.", "ai-tech"],
    ["sc-oauth-flow", "OAuth Handshake", "Browser, app, and identity provider lanes stepping through token swap.", "documentary"],
    ["sc-threat-model", "Threat Model Map", "Trust boundaries and attack surfaces marked with crisp shield icons.", "documentary"],
    ["sc-zero-trust", "Zero-Trust Gate", "Per-request identity verification checkpoints guarding private zones.", "documentary"],
    ["sc-ci-cd-pipe", "CI/CD Release Line", "Build, test, sign, and deploy stages with live pass/fail chips.", "product-launch"],
    ["sc-incident-flow", "Incident Response", "Detect, triage, mitigate, and postmortem swimlane timeline.", "documentary"],
  ].map(([id, label, blurb, category], idx): Spec => ({
    id,
    label,
    blurb,
    category: category as Spec["category"],
    engine: "code",
    tags: ["seecode", "diagram", "architecture"],
    mode: idx % 2 === 0 ? "dark" : "light",
    ground: idx % 2 === 0 ? "#0c111d" : "#f8fafc",
    ink: idx % 2 === 0 ? "#f1f5f9" : "#0f172a",
    accent: ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#fb7185"][idx % 5],
    accent2: ["#818cf8", "#22d3ee", "#f59e0b", "#4ade80", "#60a5fa"][idx % 5],
    font: "Inter",
    labelFont: "JetBrains Mono",
    drawingNotes: `Clean semantic JSON-driven ${label} diagram: crisp rounded nodes, orthogonal routed arrows, subtle animated signal pulses, and balanced whitespace.`,
    ...SEECODE(id),
  })),

  // ── 8 Garinmckayl/anima biology & schematic styles (MIT) ──────────────────
  { id: "anima-cell-cutaway", label: "Isometric Cell Cutaway", blurb: "Layered membrane cross-section highlighting organelles with sourced scientific callouts.", category: "science-3d", engine: "code", tags: ["anima", "biology", "cell"], mode: "dark", ground: "#0b1720", ink: "#e6f6f9", accent: "#2dd4bf", accent2: "#f59e0b", drawingNotes: "Clean translucent bilayer cross-section, soft organic SVG shading, thin white leader lines, and citation chip.", ...ANIMA("cell-cutaway") },
  { id: "anima-receptor-lock", label: "Receptor Binding", blurb: "Ligand docking schematic showing lock-and-key binding and downstream signal activation.", category: "science-3d", engine: "code", tags: ["anima", "pharmacology", "receptor"], mode: "light", ground: "#f4f9f9", ink: "#12262e", accent: "#0d9488", accent2: "#e11d48", drawingNotes: "Minimal vector membrane receptor silhouette, smooth docking ligand motion, glowing cascade indicator.", ...ANIMA("receptor-binding") },
  { id: "anima-metabolic-loop", label: "Metabolic Pathway", blurb: "Circular enzyme-catalyzed biochemical reaction map with molecule badges and ATP counters.", category: "science-3d", engine: "code", tags: ["anima", "biochemistry", "pathway"], mode: "light", ground: "#f8faf5", ink: "#1e2a1b", accent: "#16a34a", accent2: "#f59e0b", drawingNotes: "Clean cyclic reaction ring, enzyme pills on arc midpoints, subtle substrate dots traveling clockwise.", ...ANIMA("metabolic-pathway") },
  { id: "anima-vascular-flow", label: "Vascular Circulation", blurb: "Dual-tone oxygenated vs deoxygenated vessel schematics with rhythmic pulse flow.", category: "science-3d", engine: "code", tags: ["anima", "anatomy", "bloodflow"], mode: "dark", ground: "#101218", ink: "#f3f4f6", accent: "#ef4444", accent2: "#3b82f6", drawingNotes: "Crisp red/blue vessel conduits, synchronized pulsing flow markers, and sourced numerical rate pills.", ...ANIMA("vascular-flow") },
  { id: "anima-synapse-spark", label: "Synaptic Transmission", blurb: "Axon terminal cross-section showing vesicle release crossing the synaptic cleft.", category: "science-3d", engine: "code", tags: ["anima", "neuroscience", "synapse"], mode: "dark", ground: "#0d0f1a", ink: "#eef2ff", accent: "#818cf8", accent2: "#38bdf8", drawingNotes: "Stylized axon/dendrite cleft, drifting neurotransmitter dots, glowing receptor activation flash.", ...ANIMA("synapse-transmission") },
  { id: "anima-immune-defense", label: "Immune Response Map", blurb: "Color-coded cell defenders intercepting targets with concise phase-by-phase labels.", category: "science-3d", engine: "code", tags: ["anima", "immunology", "defense"], mode: "light", ground: "#f9f8f4", ink: "#1f2937", accent: "#0284c7", accent2: "#dc2626", drawingNotes: "Clean flat scientific icons for antibodies and macrophages, clear directional arrows, subtle legend bar.", ...ANIMA("immune-response") },
  { id: "anima-gene-helix", label: "Transcription Helix", blurb: "Unzipping DNA strand diagram translating base pairs into messenger RNA step by step.", category: "science-3d", engine: "code", tags: ["anima", "genetics", "dna"], mode: "dark", ground: "#08141e", ink: "#ecfeff", accent: "#22d3ee", accent2: "#a78bfa", drawingNotes: "Crisp ladder base-pair geometry, smooth sliding polymerase highlight, and emerging mRNA ribbon.", ...ANIMA("gene-transcription") },
  { id: "anima-organ-plate", label: "Clinical Anatomy Plate", blurb: "Sourced editorial medical plate combining muted tissue tones with crisp index labels.", category: "science-3d", engine: "code", tags: ["anima", "medical", "plate"], mode: "light", ground: "#faf7f2", ink: "#24211e", accent: "#b91c1c", accent2: "#0f766e", drawingNotes: "Textbook-grade warm ivory plate, muted anatomical linework, crisp numbered leader pins, and reference tag.", ...ANIMA("organ-plate") },

  // ── 6 kevintngo/statechart-art & cursor/plugins/pstack styles (MIT) ───────
  { id: "state-hand-chart", label: "Hand-Drawn Statechart", blurb: "Formal state machines rendered with dry-media pencil strokes and organic rounded states.", category: "courses-books", engine: "code", tags: ["statechart", "hand-drawn", "formal"], mode: "light", ground: "#faf6ee", ink: "#212121", accent: "#d9480f", accent2: "#1971c2", drawingNotes: "Slightly hand-wobbled rounded state boxes, curved dry-media transition arrows, active state highlight ring.", ...STATECHART("hand-drawn-statechart") },
  { id: "state-trace-walk", label: "Formal Trace Walk", blurb: "Step-by-step counterexample trace highlighting exact state transitions and invariants.", category: "ai-tech", engine: "code", tags: ["statechart", "tla", "trace"], mode: "dark", ground: "#101218", ink: "#e5e7eb", accent: "#f59e0b", accent2: "#ef4444", drawingNotes: "Crisp state-step ribbon across the top, highlighted invariant check badge, animated edge traversal.", ...STATECHART("formal-trace-walk") },
  { id: "state-petri-flow", label: "Petri Net Tokens", blurb: "Concurrent places and transitions animated with crisp moving resource tokens.", category: "ai-tech", engine: "code", tags: ["statechart", "petri", "concurrency"], mode: "light", ground: "#f5f7fa", ink: "#1e293b", accent: "#0ea5e9", accent2: "#10b981", drawingNotes: "Circular place nodes, solid bar transitions, crisp black/cyan tokens hopping synchronously on firing.", ...STATECHART("petri-net") },
  { id: "state-fsm-board", label: "Finite Machine Board", blurb: "Clean hierarchical state diagram showing nested substates, entry guards, and actions.", category: "product-launch", engine: "code", tags: ["statechart", "fsm", "hierarchy"], mode: "dark", ground: "#0f172a", ink: "#f1f5f9", accent: "#38bdf8", accent2: "#a78bfa", drawingNotes: "Nested compound state containers, mono guard labels in brackets, glowing active substate pill.", ...STATECHART("fsm-board") },
  { id: "state-retry-backoff", label: "Retry Backoff Chart", blurb: "Resilience state loop visualizing exponential backoff, jitter, and circuit-breaker trips.", category: "ai-tech", engine: "code", tags: ["statechart", "retry", "resilience"], mode: "dark", ground: "#0c1117", ink: "#e6edf3", accent: "#22c55e", accent2: "#f97316", drawingNotes: "Clean closed/open/half-open state triangle with exponential delay bars and live attempt counter.", ...STATECHART("retry-backoff") },
  { id: "state-consensus-ring", label: "Consensus Quorum Graph", blurb: "Distributed leader election and quorum voting animated across replica nodes.", category: "ai-tech", engine: "code", tags: ["statechart", "consensus", "distributed"], mode: "dark", ground: "#0a0f1a", ink: "#e2e8f0", accent: "#60a5fa", accent2: "#34d399", drawingNotes: "Symmetric node ring, pulsing vote arcs, gold crown badge on elected leader, quorum threshold meter.", ...STATECHART("consensus-quorum") },
];

const outDir = join(ROOT, "styles", "art");
const specDir = join(ROOT, "docs", "styles", "specs");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(specDir, { recursive: true });

const seenIds = new Set<string>();
const seenLabels = new Set<string>();
for (const s of SPECS) {
  if (seenIds.has(s.id)) throw new Error(`Duplicate id: ${s.id}`);
  const nl = s.label.trim().toLowerCase();
  if (seenLabels.has(nl)) throw new Error(`Duplicate label: ${s.label}`);
  seenIds.add(s.id);
  seenLabels.add(nl);
  writeFileSync(join(outDir, `${s.id}.json`), JSON.stringify(toStyle(s), null, 2) + "\n", "utf8");
  if (s.method === "clean-room") {
    writeFileSync(
      join(specDir, `${s.id}.md`),
      `# ${s.label} (\`${s.id}\`)\n\n` +
      `- **Category:** ${s.category}\n` +
      `- **Engine:** ${s.engine} (HyperFrames)\n` +
      `- **Origin:** ${s.inspiredBy ?? s.origin}\n` +
      `- **Method:** clean-room (original implementation from behavioural description only; no source code or assets copied)\n` +
      `- **Licence:** ${s.licence}\n\n` +
      `## Visual specification\n\n` +
      `${s.blurb}\n\n` +
      `- **Palette:** ground \`${s.ground}\`, ink \`${s.ink}\`, accent \`${s.accent}\`, accent2 \`${s.accent2}\`\n` +
      `- **Mode:** ${s.mode}\n` +
      `- **Drawing notes:** ${s.drawingNotes}\n`,
      "utf8",
    );
  }
}

console.log(`Generated ${SPECS.length} first-class styles into styles/art/`);
