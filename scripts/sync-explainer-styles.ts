/**
 * Replicate all 132 MIT-licensed styles & interactive Three.js / Canvas examples from
 * doorlessai/explainer-video with unique studio IDs, unique display names, contrast-checked
 * palettes, and style-tailored conversation personality presets.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT } from "../src/lib/util.ts";
import { ensureContrast, contrast } from "../src/pipeline/direction.ts";
import { provenanceMarkdown, validateCatalog } from "../src/styles.ts";
import type { PersonalityPreset } from "../src/types.ts";

interface StyleRename {
  id: string;
  label: string;
}

/** Deterministic, unique studio ID & unique clean Title Case display name for every single one of the 132 styles. */
const STYLE_MAP: Record<string, StyleRename> = {
  // 01 · product-launch (10)
  "macbook-3d-showcase": { id: "titanium-laptop-stage", label: "Titanium Laptop Stage" },
  "saas-spatial-tour": { id: "spatial-glass-walk", label: "Spatial Glass Walk" },
  "iphone-spatial-reel": { id: "handset-studio-reel", label: "Handset Studio Reel" },
  "spatial-command-k": { id: "command-palette-beam", label: "Command Palette Beam" },
  "github-3d-skyline": { id: "commit-skyline-3d", label: "Commit Skyline 3D" },
  "bento-keynote": { id: "keynote-bento-wall", label: "Keynote Bento Wall" },
  "product-hunt-teaser": { id: "launch-day-spotlight", label: "Launch Day Spotlight" },
  "before-after-ux-slider": { id: "split-wipe-redesign", label: "Split Wipe Redesign" },
  "pricing-tier-magnet": { id: "pro-tier-magnet", label: "Pro Tier Magnet" },
  "founder-mrr-milestone": { id: "revenue-milestone-log", label: "Revenue Milestone Log" },

  // 02 · viral-shorts (11)
  "kinetic-stomp-drums": { id: "stomp-drum-typography", label: "Stomp Drum Typography" },
  "social-thread-viral": { id: "viral-thread-breakdown", label: "Viral Thread Breakdown" },
  "year-wrapped-recap": { id: "annual-wrapped-mosaic", label: "Annual Wrapped Mosaic" },
  "satire-punch-explainer": { id: "snark-punch-satire", label: "Snark Punch Satire" },
  "quiz-countdown-hook": { id: "five-second-brain-quiz", label: "Five-Second Brain Quiz" },
  "receipt-expose-scroll": { id: "itemized-receipt-expose", label: "Itemized Receipt Expose" },
  "day30-challenge-tracker": { id: "thirty-day-scoreboard", label: "Thirty-Day Scoreboard" },
  "quote-highlighter-reel": { id: "margin-quote-highlight", label: "Margin Quote Highlight" },
  "viral-retention-hook": { id: "viral-retention-card", label: "Viral Retention Card" },
  "casually-minimal-doodle": { id: "minimal-doodle-stick", label: "Minimal Doodle Stick" },
  "infographics-flat-motion": { id: "vivid-flat-infographic", label: "Vivid Flat Infographic" },

  // 03 · ai-tech (18)
  "agent-swarm-orch": { id: "agent-swarm-topology", label: "Agent Swarm Topology" },
  "cinema-code-diff": { id: "code-diff-flamegraph", label: "Code Diff & Flamegraph" },
  "cli-terminal-launch": { id: "frosted-terminal-cli", label: "Frosted Terminal CLI" },
  "llm-transformer-3d": { id: "neural-matrix-lattice", label: "Neural Matrix Lattice" },
  "system-arch-iso": { id: "isometric-cloud-mesh", label: "Isometric Cloud Mesh" },
  "algorithm-manim-canvas": { id: "wave-search-visualizer", label: "Wave Search Visualizer" },
  "intuitive-3d-physics": { id: "semiconductor-field-3d", label: "Semiconductor Field 3D" },
  "kinetic-data-poster": { id: "kinetic-metric-poster", label: "Kinetic Metric Poster" },
  "stat-chart-race": { id: "animated-rank-race", label: "Animated Rank Race" },
  "ai-risk-creature-fable": { id: "painted-fable-stage", label: "Painted Fable Stage" },
  "ai-automation-pipeline": { id: "autonomous-flow-rig", label: "Autonomous Flow Rig" },
  "old-vs-new-workflow": { id: "dual-clock-comparison", label: "Dual Clock Comparison" },
  "prompt-to-profit-loop": { id: "channel-flywheel-loop", label: "Channel Flywheel Loop" },
  "side-hustle-scoreboard": { id: "model-roi-scoreboard", label: "Model ROI Scoreboard" },
  "api-cost-showdown": { id: "cloud-vs-oss-ledger", label: "Cloud vs Open-Source Ledger" },
  "local-vs-cloud-stack": { id: "local-vs-cloud-compute", label: "Local vs Cloud Compute" },
  "tool-stack-blueprint": { id: "creator-stack-blueprint", label: "Creator Stack Blueprint" },
  "branch-hardware-3d": { id: "silicon-trace-cutaway", label: "Silicon Trace Cutaway" },

  // 04 · documentary (14)
  "coldfusion-empire": { id: "silicon-empire-docu", label: "Silicon Empire Chronicle" },
  "vox-halftone": { id: "relief-halftone-map", label: "Relief Halftone Atlas" },
  "magnates-corkboard": { id: "red-thread-corkboard", label: "Red-Thread Corkboard" },
  "split-timeline-heist": { id: "dual-timeline-heist", label: "Dual Timeline Heist" },
  "sunnyv2-rise-fall": { id: "creator-rise-fall-reel", label: "Creator Rise & Fall Reel" },
  "aviation-blackbox-radar": { id: "blackbox-flight-radar", label: "Black-Box Flight Radar" },
  "fern-3d-crime-room": { id: "noir-vault-diorama", label: "Noir Vault Diorama" },
  "ponzi-pyramid-collapse": { id: "pyramid-liquidity-crash", label: "Pyramid Liquidity Crash" },
  "dayone-docu-essay": { id: "crimson-monochrome-essay", label: "Crimson Monochrome Essay" },
  "aviation-design-chronicle": { id: "polar-airframe-cutaway", label: "Polar Airframe Cutaway" },
  "kento-bento-blueprint": { id: "papercraft-heist-plan", label: "Papercraft Heist Plan" },
  "lemmino-noir-dossier": { id: "casefile-noir-dossier", label: "Casefile Noir Dossier" },
  "epichistory-3d-campaign": { id: "dramatic-sea-campaign", label: "Dramatic Sea Campaign" },
  "macmave-3d-mystery": { id: "obsidian-dossier-mystery", label: "Night Search Diorama" },

  // 05 · finance-maps (31)
  "3d-globe-network": { id: "subsea-orbital-globe", label: "Subsea & Orbital Globe" },
  "geopolitics-chokepoint": { id: "strait-chokepoint-globe", label: "Strait Chokepoint Globe" },
  "wealth-compounding": { id: "compound-ledger-curve", label: "Compound Ledger Curve" },
  "macro-cycle-clock": { id: "macro-credit-gearwork", label: "Macro Credit Gearwork" },
  "rich-vs-broke-cashflow": { id: "dual-paycheck-cashflow", label: "Dual Paycheck Cashflow" },
  "inflation-basket-shrink": { id: "grocery-shrinkflation-test", label: "Grocery Shrinkflation Test" },
  "spotlight-map-flyover": { id: "topographic-spotlight-map", label: "Topographic Spotlight Map" },
  "empire-territory-timelapse": { id: "hub-footprint-timelapse", label: "Hub Footprint Timelapse" },
  "battle-map-tactics": { id: "double-envelopment-map", label: "Tactical Envelopment Map" },
  "billion-dark-cinema": { id: "monochrome-noir-essay", label: "Quiet Capital Essay" },
  "metro-line-growth": { id: "transit-rail-chronicle", label: "Transit Rail Chronicle" },
  "ops-room-track": { id: "fleet-taskforce-radar", label: "Fleet Task-Force Radar" },
  "military-toe-cards": { id: "formation-order-cards", label: "Formation Order Cards" },
  "siege-fortress-diagram": { id: "bastion-siege-cutaway", label: "Bastion Siege Cutaway" },
  "naval-convoy-chart": { id: "sea-convoy-lane-chart", label: "Sea Convoy Lane Chart" },
  "polity-year-morph": { id: "dynasty-border-atlas", label: "Dynasty Border Atlas" },
  "empire-rank-timeline": { id: "sovereign-peak-timeline", label: "Sovereign Peak Timeline" },
  "border-microcartography": { id: "enclave-border-zoom", label: "Enclave Border Zoom" },
  "geo-puzzle-diagram": { id: "lost-harbor-cartography", label: "Lost Harbor Cartography" },
  "nation-animated-chronicle": { id: "partition-border-chronicle", label: "Partition Border Chronicle" },
  "rise-fall-map-essay": { id: "diplomatic-treaty-map", label: "Diplomatic Treaty Map" },
  "ancient-civ-mapboard": { id: "bronze-age-migration-board", label: "Bronze Age Migration Board" },
  "token-senate-diagram": { id: "senate-chamber-tokens", label: "Senate Chamber Tokens" },
  "flotilla-track-diagram": { id: "carrier-duel-track-board", label: "Carrier Duel Track Board" },
  "finance-diorama-3d": { id: "exchange-floor-diorama", label: "Exchange Floor Diorama" },
  "polymatter-vector-econ": { id: "pastel-logistics-econ", label: "Pastel Logistics Econ" },
  "realdata-3d-columns": { id: "monument-height-lineup", label: "Monument Height Lineup" },
  "bazbattles-war-parchment": { id: "parchment-heraldry-map", label: "Parchment Heraldry Map" },
  "eastory-frontline-map": { id: "frontline-advance-atlas", label: "Frontline Advance Atlas" },
  "geohistory-map-chronicle": { id: "flat-treaty-reunification", label: "Flat Border Evolution" },
  "oversimplified-history-stage": { id: "comic-campaign-atlas", label: "Comic Campaign Atlas" },

  // 06 · science-3d (33)
  "blackhole-glsl": { id: "relativistic-well-shader", label: "Relativistic Well Shader" },
  "exploded-3d": { id: "liquid-cooled-node-3d", label: "Liquid-Cooled Node 3D" },
  "kurzgesagt-cosmos": { id: "prism-vector-cosmos", label: "Prism Vector Cosmos" },
  "bio-cellular-micro": { id: "islet-micro-anatomy", label: "Pancreatic Tissue Anatomy" },
  "wealth-scale-skyscraper": { id: "billion-cube-skyline", label: "Million-Cube City Scale" },
  "dopamine-brain-spike": { id: "dopamine-synapse-pathway", label: "Dopamine Synapse Pathway" },
  "clean-vector-explainer": { id: "habit-feedback-vector", label: "Habit Feedback Vector" },
  "motorsport-crash-replay": { id: "slipstream-impact-replay", label: "Slipstream Impact Replay" },
  "heritage-architecture-walk": { id: "colonnade-stone-walk", label: "Colonnade Stone Reconstruction" },
  "amerra-medical-3d": { id: "airway-droplet-3d", label: "Airway Droplet 3D" },
  "ancient-athens-3d": { id: "acropolis-marble-walk", label: "Marble Acropolis Walk" },
  "astrum-space-odyssey": { id: "deep-cosmos-voyager", label: "Deep Cosmos Probe Flyby" },
  "cellular-bio-3d": { id: "bioluminescent-atp-cell", label: "Bioluminescent ATP Synthase" },
  "crash-physics-3d": { id: "chassis-collision-sim", label: "Chassis Collision Dynamics" },
  "evolution-agent-blobs": { id: "cooperation-blob-sim", label: "Cooperation Blob Arena" },
  "hoog-3d-monolith": { id: "kinetic-viaduct-monolith", label: "Kinetic Viaduct Engineering" },
  "lesics-engineering-3d": { id: "brushless-stator-cutaway", label: "Brushless Stator Cutaway" },
  "science-scale-journeys": { id: "stratosphere-altitude-run", label: "Stratosphere Altitude Scale" },
  "pharma-moa-whiteboard": { id: "receptor-binding-whiteboard", label: "Receptor Binding Whiteboard" },
  "machine-cutaway-3d": { id: "hydraulic-dozer-cutaway", label: "Hydraulic Actuator Cutaway" },
  "engineering-force-diagram": { id: "bernoulli-flow-vectors", label: "Fluid Force & Vector Sketch" },
  "civic-infra-exploded": { id: "subsea-cable-exploded", label: "Subsea Infrastructure Exploded" },
  "structural-load-sketch": { id: "retaining-wall-moments", label: "Structural Moment Diagram" },
  "industrial-flow-cutaway": { id: "fractionation-column-flow", label: "Fractionation Column Cutaway" },
  "nautical-diagram-cutaway": { id: "trimaran-hull-stability", label: "Trimaran Hull Stability" },
  "anatomy-orbit-tutorial": { id: "rotator-cuff-orbit-3d", label: "Shoulder Muscle Orbit 3D" },
  "organ-physiology-anim": { id: "venous-return-circulation", label: "Venous Return Physiology" },
  "clinical-procedure-3d": { id: "surgical-layer-cutaway", label: "Clinical Layer Animation" },
  "cosmos-ambient-odyssey": { id: "observable-horizon-drift", label: "Observable Horizon Odyssey" },
  "speculative-ship-systems": { id: "orbital-drive-cutaway", label: "Propulsion Deck Cutaway" },
  "canon-ship-turntable": { id: "hull-strut-turntable", label: "Starship Frame Turntable" },
  "globaldata-3d-scale": { id: "dark-stage-lunar-lineup", label: "Planetary Radius Arena" },
  "nasa-cosmos-sim": { id: "orbital-telescope-lensing", label: "Deep Orbit Lensing Sim" },

  // 07 · courses-books (9)
  "domino-chain-3d": { id: "exponential-domino-chain", label: "Exponential Domino Chain" },
  "pareto-80-20-lever": { id: "pareto-fulcrum-balance", label: "Pareto Fulcrum Balance" },
  "desktop-stickman-studio": { id: "cursor-rebellion-desk", label: "Cursor Rebellion Workspace" },
  "mindset-minimal-ink": { id: "mythic-ink-chronicle", label: "Noise Subtraction Essay" },
  "stick-qa-history": { id: "history-chalk-qa", label: "Stickman History Q&A" },
  "illustrated-civilization-story": { id: "chalk-seal-archaeology", label: "Chalkboard Civilization Sketch" },
  "domain-knowledge-poster": { id: "discipline-taxonomy-poster", label: "Discipline Taxonomy Map" },
  "cgpgrey-stick-logic": { id: "monochrome-crown-logic", label: "Monochrome Ballot Logic" },
  "schooloflife-vintage-collage": { id: "vintage-collage-essay", label: "Vintage Gouache Collage" },

  // 08 · creative-brand (6)
  "quantum-fluid-shader": { id: "quantum-wavefield-glsl", label: "Quantum Wavefield Shader" },
  "swiss-kinetic": { id: "swiss-grid-kinetic", label: "Swiss Grid Typography" },
  "cyberpunk-glitch": { id: "neural-glitch-hud", label: "High-Contrast Breach HUD" },
  "liquid-glass-manifesto": { id: "optical-liquid-glass", label: "Optical Liquid Glass" },
  "teded-editorial-cutout": { id: "storybook-paper-cutout", label: "Botanical Paper Cutout" },
  "sports-telestrator": { id: "pitch-tactical-board", label: "Match Telestrator Pitch" },
};

const CATEGORIES = [
  { id: "product-launch", label: "Product & App Showcases", blurb: "Hardware reveals, spatial UI walkthroughs, bento specs and founder milestones." },
  { id: "viral-shorts", label: "Viral Shorts & Countdowns", blurb: "High-tempo typography hooks, receipts, threads and retention patterns." },
  { id: "ai-tech", label: "AI Workflows & Tech Reviews", blurb: "Terminals, silicon cutaways, agent graphs, code diffs and cost comparisons." },
  { id: "documentary", label: "Investigations & Documentaries", blurb: "Evidence boards, noir dossiers, black-box timelines and crime dioramas." },
  { id: "finance-maps", label: "Business, Money & Global Maps", blurb: "Compounding curves, geopolitical chokepoints, campaign atlases and tactical charts." },
  { id: "science-3d", label: "How Things Work & 3D Cutaways", blurb: "Exploded machines, clinical biology, orbital physics and scale comparisons." },
  { id: "courses-books", label: "Mindset, Psychology & Books", blurb: "Stick-figure logic, chalkboard history, domino leverage and vintage collages." },
  { id: "creative-brand", label: "Cinematic Essays & Visual Craft", blurb: "GLSL wavefields, Swiss grid typography, liquid glass and tactical telestrators." },
];

const HEX = /^#[0-9a-f]{6}$/i;
function lum(h: string) {
  const rgb = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return rgb.map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}

function buildPalette(rawPalette: string[]) {
  const clean = rawPalette.filter(x => HEX.test(x)).map(x => x.toLowerCase());
  const ground = clean[0] ?? "#0b0f17";
  const dark = lum(ground) < 0.25;
  const others = clean.slice(1);
  // Pick a crisp accent with best visibility against ground
  const scored = [...others].sort((a, b) => contrast(b, ground) - contrast(a, ground));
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
  if (cat === "product-launch") {
    return {
      captionFont: "Inter", valueFont: "Archivo Black", labelFont: "JetBrains Mono",
      captionStyle: "sans-fill" as const, motif: "perspective-floor", texture: "none" as const,
      motion: { camera: "power2.out", arrive: "expo.out", title: "slot" as const, transition: "fade" as const, pace: "brisk" as const },
    };
  }
  if (cat === "viral-shorts") {
    return {
      captionFont: "Archivo Black", valueFont: "Oswald", labelFont: "Space Mono",
      captionStyle: id.includes("quote") || id.includes("receipt") ? "paper-card" as const : "sans-fill" as const,
      motif: mode === "light" ? "paper" : "dot-grid", texture: mode === "light" ? "paper" as const : "none" as const,
      motion: { camera: "power3.out", arrive: "back.out(1.6)", title: "pop" as const, transition: "cut" as const, pace: "brisk" as const },
    };
  }
  if (cat === "ai-tech") {
    return {
      captionFont: "Inter", valueFont: "IBM Plex Mono", labelFont: "JetBrains Mono",
      captionStyle: id.includes("terminal") || id.includes("hud") ? "arcade-outline" as const : "sans-fill" as const,
      motif: id.includes("terminal") ? "retro-desk" : "blueprint", texture: "grid" as const,
      motion: { camera: "power2.inOut", arrive: "expo.out", title: "line-blur" as const, transition: "cut" as const, pace: "steady" as const },
    };
  }
  if (cat === "documentary") {
    return {
      captionFont: "EB Garamond", valueFont: "Oswald", labelFont: "IBM Plex Mono",
      captionStyle: "serif-fill" as const,
      motif: mode === "light" ? "paper" : "plain", texture: "grain" as const,
      motion: { camera: "power1.inOut", arrive: "power3.out", title: "blur-words" as const, transition: "fade" as const, pace: "tense" as const },
    };
  }
  if (cat === "finance-maps") {
    return {
      captionFont: "Playfair Display", valueFont: "Oswald", labelFont: "IBM Plex Mono",
      captionStyle: mode === "light" ? "paper-card" as const : "serif-fill" as const,
      motif: mode === "light" ? "paper" : "blueprint", texture: mode === "light" ? "paper" as const : "none" as const,
      motion: { camera: "power2.inOut", arrive: "power3.out", title: "word-ink" as const, transition: "fade" as const, pace: "steady" as const },
    };
  }
  if (cat === "science-3d") {
    return {
      captionFont: "Inter", valueFont: "EB Garamond", labelFont: "IBM Plex Mono",
      captionStyle: "sans-fill" as const,
      motif: mode === "dark" ? "starfield" : "dot-grid", texture: "none" as const,
      motion: { camera: "sine.inOut", arrive: "power3.out", title: "blur-words" as const, transition: "fade" as const, pace: "steady" as const },
    };
  }
  if (cat === "courses-books") {
    return {
      captionFont: "Nunito", valueFont: "Playfair Display", labelFont: "IBM Plex Mono",
      captionStyle: mode === "light" ? "paper-card" as const : "serif-fill" as const,
      motif: mode === "dark" ? "chalkboard" : "paper", texture: mode === "light" ? "paper" as const : "grain" as const,
      motion: { camera: "power2.out", arrive: "back.out(1.4)", title: "word-ink" as const, transition: "cut" as const, pace: "steady" as const },
    };
  }
  // creative-brand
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
    "product-launch": {
      id: "maker-critic",
      label: "Chloe & Kai (Design vs Builder)",
      blurb: "Pickky UX designer challenges an obsessive founder live during a launch teardown.",
      dynamicTone: "brisk product critique with razor-sharp demos and witty pushback",
      characters: [
        { name: "Chloe", role: "female", kokoroVoice: "bf_emma", persona: "opinionated designer intolerant of fluff or slow workflows" },
        { name: "Kai", role: "male", kokoroVoice: "am_michael", persona: "pragmatic builder excited to show real latency and polish wins" },
      ],
    },
    "viral-shorts": {
      id: "deadpan-pair",
      label: "Ned & Quinn (Deadpan vs Hyped)",
      blurb: "Over-hyped trend chaser collides with deadpan fact-checker in fast short turns.",
      dynamicTone: "snappy comedic contrast with deadpan reality checks",
      characters: [
        { name: "Quinn", role: "female", kokoroVoice: "af_bella", persona: "dramatic internet-native host hooked on viral numbers" },
        { name: "Ned", role: "male", kokoroVoice: "bm_fable", persona: "dry deadpan realist who punctures hype in five words" },
      ],
    },
    "ai-tech": {
      id: "systems-pair",
      label: "Aria & Devon (Benchmarks & Internals)",
      blurb: "Systems architect traces what actually happens in hardware while Devon tests edge cases.",
      dynamicTone: "nerdy deep-dive dialogue with concrete metrics and sharp reactions",
      characters: [
        { name: "Devon", role: "male", kokoroVoice: "am_onyx", persona: "hands-on developer breaking abstractions with real benchmarks" },
        { name: "Aria", role: "female", kokoroVoice: "af_sarah", persona: "lucid systems engineer explaining silicon and architecture intuitively" },
      ],
    },
    "documentary": {
      id: "investigative-duo",
      label: "Mara & Vance (Reporter & Insider)",
      blurb: "Investigative reporter reconstructs the paper trail with a cautious whistleblower.",
      dynamicTone: "tense investigative cross-examination paced around evidence reveals",
      characters: [
        { name: "Mara", role: "female", kokoroVoice: "af_bella", persona: "relentless investigative journalist pressing timestamps and receipts" },
        { name: "Vance", role: "male", kokoroVoice: "bm_lewis", persona: "measured insider revealing quiet structural flaws" },
      ],
    },
    "finance-maps": {
      id: "strategist-historian",
      label: "Sam & Arthur (Trader & Historian)",
      blurb: "Street strategist tracks incentive flows while an economic historian spots historical echoes.",
      dynamicTone: "analytical debate linking incentives, geography, and money trails",
      characters: [
        { name: "Sam", role: "male", kokoroVoice: "am_puck", persona: "street-smart analyst chasing margins, incentives, and chokepoints" },
        { name: "Arthur", role: "male", kokoroVoice: "bm_daniel", persona: "seasoned historian connecting centuries of trade and power shifts" },
      ],
    },
    "science-3d": {
      id: "explorer-physicist",
      label: "Leo & Nova (Wonder vs Mechanism)",
      blurb: "Imaginative explorer pictures the scale while Nova unpacks the physical laws underneath.",
      dynamicTone: "curiosity-driven wonder grounded in crisp first-principles physics",
      characters: [
        { name: "Leo", role: "male", kokoroVoice: "am_echo", persona: "imaginative visual thinker asking what happens at the extremes" },
        { name: "Nova", role: "female", kokoroVoice: "af_nova", persona: "clear scientist translating physical forces and biology step by step" },
      ],
    },
    "courses-books": {
      id: "socratic-coaches",
      label: "Elena & Marcus (Socratic Studio)",
      blurb: "Reflective mentor unpacks mental models with a restless practitioner testing every habit.",
      dynamicTone: "thoughtful Socratic dialogue with memorable analogies and gentle irony",
      characters: [
        { name: "Marcus", role: "male", kokoroVoice: "am_puck", persona: "restless learner questioning common productivity clichés" },
        { name: "Elena", role: "female", kokoroVoice: "af_heart", persona: "lucid essayist weaving philosophy and cognitive experiments smoothly" },
      ],
    },
    "creative-brand": {
      id: "director-analyst",
      label: "Trent & Maya (Tactician & Craft Critic)",
      blurb: "Creative director and tactical analyst dissect positioning, rhythm, and composition live.",
      dynamicTone: "observant creative breakdown with kinetic callouts and sharp contrasts",
      characters: [
        { name: "Maya", role: "female", kokoroVoice: "bf_alice", persona: "sharp creative critic noticing visual geometry and pacing" },
        { name: "Trent", role: "male", kokoroVoice: "am_adam", persona: "tactical strategist breaking down positioning moves frame by frame" },
      ],
    },
  };

  const soloEssay: PersonalityPreset = {
    id: "solo-distinct-host",
    label: "Solo Signature Narrator",
    blurb: "Single unmistakable host voice with a crisp editorial POV (zero robotic textbook tone).",
    dynamicTone: "direct solo commentary with strong hooks, rhetorical pivots, and vivid concrete details",
    characters: [
      { name: "Narrator", role: "narrator", kokoroVoice: cat === "documentary" ? "bm_lewis" : cat === "product-launch" ? "bf_emma" : "af_heart", persona: "incisive solo storyteller who keeps every sentence taut and visual" },
    ],
  };

  return {
    personalities: [maxGreg, categorySecond[cat] ?? categorySecond["ai-tech"], soloEssay],
    traits: [
      "Skeptical & punchy",
      "Dry engineering wit",
      "Investigative grit",
      "Fast startup urgency",
      "Socratic wonder",
      "Deadpan irony",
    ],
  };
}

function cleanStyleDoc(rawMd: string, origId: string, newId: string, newLabel: string, origTitle: string): string {
  const lines = rawMd.split(/\r?\n/);
  if (lines.length && lines[0].startsWith("#")) {
    lines[0] = `# ${newLabel} (\`${newId}\`)`;
  }
  const adapted = lines.join("\n")
    .replace(new RegExp(origId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), newId)
    .replace(/https:\/\/renoise\.ai[^\s)>"]*/g, "");
  return `${adapted.trim()}\n\n---\n_Adopted MIT aesthetic specification originally authored as "${origTitle}" (\`${origId}\`) in \`doorlessai/explainer-video\` (Crazy Mei, MIT License)._\n`;
}

async function main() {
  const srcRoot = resolve(process.argv[2] ?? "/tmp/explainer-video-ref");
  const stylesSrcDir = join(srcRoot, "styles");
  if (!existsSync(stylesSrcDir)) throw new Error(`Reference repo styles missing at ${stylesSrcDir}`);

  const dirs = readdirSync(stylesSrcDir).filter(d => existsSync(join(stylesSrcDir, d, "style.json"))).sort();
  if (dirs.length !== 132) throw new Error(`Expected 132 styles in ${stylesSrcDir}, found ${dirs.length}`);

  const artDir = join(ROOT, "styles", "art");
  const exDir = join(ROOT, "styles", "examples");
  const oldSamples = join(ROOT, "styles", "samples");
  const postersDir = join(ROOT, "app", "assets", "styles");

  // Clean old catalog styles/samples/posters so app selections reflect the 132 replicated styles cleanly
  rmSync(artDir, { recursive: true, force: true });
  rmSync(exDir, { recursive: true, force: true });
  rmSync(oldSamples, { recursive: true, force: true });
  rmSync(postersDir, { recursive: true, force: true });
  mkdirSync(artDir, { recursive: true });
  mkdirSync(exDir, { recursive: true });
  mkdirSync(postersDir, { recursive: true });

  writeFileSync(join(ROOT, "styles", "categories.json"), JSON.stringify(CATEGORIES, null, 2) + "\n");

  for (const origSlug of dirs) {
    const mapped = STYLE_MAP[origSlug];
    if (!mapped) throw new Error(`Missing STYLE_MAP entry for "${origSlug}"`);
    const meta = JSON.parse(readFileSync(join(stylesSrcDir, origSlug, "style.json"), "utf8"));
    const cat = String(meta.station).replace(/^\d+-/, "");
    if (!CATEGORIES.some(c => c.id === cat)) throw new Error(`Unexpected station ${meta.station} -> ${cat}`);

    const pal = buildPalette(Array.isArray(meta.palette) ? meta.palette : []);
    const fm = fontsAndMotion(cat, mapped.id, pal.mode);
    const { personalities, traits } = buildPersonalities(cat, mapped.label);

    const formats = ["documentary", "courses-books", "creative-brand"].includes(cat)
      ? ["explainer", "howto", "stickman-doc", "animated-story", "drama", "mythic"]
      : ["documentary", "finance-maps", "science-3d", "viral-shorts"].includes(cat)
        ? ["explainer", "howto", "stickman-doc", "animated-story"]
        : ["explainer", "howto", "stickman-doc"];

    const styleObj = {
      id: mapped.id,
      label: mapped.label,
      blurb: String(meta.taglineEn || `${mapped.label} motion aesthetic built in deterministic code.`).replace(/\s+/g, " ").trim(),
      formats,
      imagePrompt: `Deterministic ${meta.tech?.join(", ") || "Three.js and HiDPI Canvas"} visuals following ${mapped.label}`,
      theme: {
        ground: pal.ground,
        ink: pal.ink,
        accent: pal.accent,
        accent2: pal.accent2,
        font: fm.captionFont,
        captionStyle: fm.captionStyle,
      },
      texture: fm.texture,
      motion: fm.motion,
      swatch: [pal.ground, pal.ink, pal.accent, pal.accent2],
      graphics: "code" as const,
      explainerExample: mapped.id,
      defaults: {
        kokoroVoice: personalities[0].characters[0].kokoroVoice ?? "am_adam",
        sfxProfile: cat,
        bgmTag: meta.bgm || "editorial_pulse",
      },
      personalities,
      personalityTraits: traits,
      catalog: {
        category: cat,
        tags: [...new Set([cat, ...(Array.isArray(meta.bestForEn) ? meta.bestForEn.slice(0, 3).map((x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")) : []), "threejs"])].filter(Boolean).slice(0, 6),
        engine: "code" as const,
        source: {
          origin: "inspired-by" as const,
          inspiredBy: `doorlessai/explainer-video (${origSlug})`,
          method: "adopted-MIT" as const,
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
        drawingNotes: `Replicate the ${mapped.label} visual language: ${String(meta.taglineEn ?? "").trim()}. Tech: ${(meta.tech ?? []).join(", ")}.`,
      },
    };

    writeFileSync(join(artDir, `${mapped.id}.json`), JSON.stringify(styleObj, null, 2) + "\n");

    // Replicate example files cleanly under styles/examples/<id>/
    const exOut = join(exDir, mapped.id);
    mkdirSync(exOut, { recursive: true });
    let demoHtml = readFileSync(join(stylesSrcDir, origSlug, "demo", "index.html"), "utf8");
    demoHtml = demoHtml
      .replace(
        /<script type="importmap">[\s\S]*?<\/script>/i,
        `<script type="importmap">{"imports":{"three":"/styles/vendor/three/three.module.js"}}</script>`,
      )
      .replace(/\/node_modules\/three\/build\/three\.module\.js/g, "/styles/vendor/three/three.module.js")
      .replace(/\/node_modules\/three\/examples\/jsm\//g, "/styles/vendor/three/jsm/")
      .replace(/\/core\/runtime\//g, "/styles/runtime/")
      .replace(new RegExp(`(["'\`])${origSlug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\1`, "g"), `$1${mapped.id}$1`);
    writeFileSync(join(exOut, "demo.html"), demoHtml);

    const rawMd = readFileSync(join(stylesSrcDir, origSlug, "STYLE.md"), "utf8");
    writeFileSync(join(exOut, "STYLE.md"), cleanStyleDoc(rawMd, origSlug, mapped.id, mapped.label, String(meta.titleEn || origSlug)));
    writeFileSync(join(exOut, "style.json"), JSON.stringify({ ...meta, studioId: mapped.id, studioLabel: mapped.label, originalId: origSlug }, null, 2) + "\n");
  }

  const problems = validateCatalog();
  if (problems.length) {
    console.error(problems.map(p => `✗ ${p}`).join("\n"));
    process.exit(1);
  }
  writeFileSync(join(ROOT, "docs", "styles", "PROVENANCE.md"), provenanceMarkdown());
  console.log(`✓ Replicated ${dirs.length} styles cleanly across ${CATEGORIES.length} categories with unique IDs, unique names, personality presets, and docs/styles/PROVENANCE.md`);
}

await main();
