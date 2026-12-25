/**
 * Art direction: each video's look comes from ITS script, not from a fixed template.
 *
 * Before any diagram is drawn, an art director reads the script and picks a concept, light or dark ground, palette,
 * font pairing (only fonts the renderer bundles), caption treatment and backdrop motif that fit the content.
 * Legibility is not left to taste: contrast is measured and repaired in code (WCAG ratios on the actual colours).
 * The result (direction.json) drives compose (theme + CSS variables), the diagram kit, the diagram writer and the
 * look critic. Regenerate with `direct <slug>`; it never changes on its own after a script edit.
 */
import { existsSync } from "node:fs";
import { readJson, writeJson } from "../lib/util.ts";
import { completeJson } from "../providers/llm.ts";
import { DISPLAY_FONTS, LABEL_FONTS } from "../styles.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export { DISPLAY_FONTS, LABEL_FONTS };
export const MOTIFS = ["plain", "perspective-floor", "blueprint", "paper", "chalkboard", "starfield", "dot-grid", "match-pitch", "retro-desk"] as const;
export const CAPTION_STYLES = ["serif-fill", "sans-fill", "paper-card", "arcade-outline"] as const;

export interface Direction {
  concept: string;
  mode: "dark" | "light";
  palette: { ground: string; ink: string; accent: string; accent2: string; dim: string; grid: string };
  fonts: { caption: string; value: string; label: string };
  captionStyle: (typeof CAPTION_STYLES)[number];
  motif: (typeof MOTIFS)[number];
  /** what to avoid / do in drawings for this video, one line */
  drawingNotes: string;
  at: string;
  provider: string;
  /** contrast repairs made in code */
  repairs?: string[];
}

export const directionPath = (pr: Project) => pr.p("direction.json");
export const loadDirection = (pr: Project): Direction | null => (existsSync(directionPath(pr)) ? readJson<Direction>(directionPath(pr)) : null);

// ---------- colour maths (WCAG)
const HEX = /^#[0-9a-f]{6}$/i;
function rgb(h: string) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }
function lum(h: string) { return rgb(h).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0); }
export function contrast(a: string, b: string) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const toHex = (c: number[]) => "#" + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
/** Move a colour toward white (on dark grounds) or black (on light) until it reaches `ratio` against the ground. */
export function ensureContrast(color: string, ground: string, ratio: number): string {
  if (contrast(color, ground) >= ratio) return color;
  const dark = lum(ground) < 0.2, c = rgb(color), target = dark ? 1 : 0;
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const m = toHex(c.map(v => v + (target - v) * t));
    if (contrast(m, ground) >= ratio) return m;
  }
  return dark ? "#ffffff" : "#000000";
}

/** Validate an art direction and repair anything illegible. Unknown fonts/motifs fall back; colours must be #rrggbb. */
export function cleanDirection(raw: any, fallback: Direction): Direction {
  const p = raw?.palette ?? {};
  const col = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);
  const mode: Direction["mode"] = raw?.mode === "light" ? "light" : raw?.mode === "dark" ? "dark" : fallback.mode;
  let ground = col(p.ground, fallback.palette.ground);
  // The ground must actually be dark/light as declared.
  if (mode === "dark" && lum(ground) > 0.08) ground = "#0b0c10";
  if (mode === "light" && lum(ground) < 0.75) ground = "#f4f1ea";
  const repairs: string[] = [];
  const fix = (name: string, v: string, ratio: number) => { const f = ensureContrast(v, ground, ratio); if (f !== v) repairs.push(`${name} ${v}→${f} (≥${ratio}:1)`); return f; };
  const palette = {
    ground,
    ink: fix("ink", col(p.ink, mode === "dark" ? "#ecebe6" : "#1b1c20"), 7),
    accent: fix("accent", col(p.accent, fallback.palette.accent), 3.5),
    accent2: fix("accent2", col(p.accent2, fallback.palette.accent2), 3),
    dim: fix("dim", col(p.dim, mode === "dark" ? "#8a8f99" : "#6b6f78"), 4.5),
    grid: col(p.grid, mode === "dark" ? "#2e323a" : "#d4d0c6"),
  };
  // Grid lines must stay quiet but visible.
  const gr = contrast(palette.grid, ground);
  if (gr < 1.25 || gr > 2.6) { palette.grid = mode === "dark" ? "#2e323a" : "#d4d0c6"; repairs.push("grid reset to a quiet line colour"); }
  const pick = <T extends readonly string[]>(v: unknown, list: T, d: T[number]): T[number] => (list as readonly string[]).includes(String(v)) ? (v as T[number]) : d;
  return {
    concept: String(raw?.concept ?? fallback.concept).slice(0, 240),
    mode, palette,
    fonts: { caption: pick(raw?.fonts?.caption, DISPLAY_FONTS, fallback.fonts.caption as any), value: pick(raw?.fonts?.value, DISPLAY_FONTS, fallback.fonts.value as any), label: pick(raw?.fonts?.label, LABEL_FONTS, fallback.fonts.label as any) },
    captionStyle: pick(raw?.captionStyle, CAPTION_STYLES, fallback.captionStyle),
    motif: pick(raw?.motif, MOTIFS, fallback.motif),
    drawingNotes: String(raw?.drawingNotes ?? "").slice(0, 300),
    at: new Date().toISOString(), provider: String(raw?.provider ?? fallback.provider),
    ...(repairs.length ? { repairs } : {}),
  };
}

/** The style's own look + any user styleOptions, as a direction (contrast-repaired). */
export function styleDirection(pr: Project): Direction {
  const th = pr.format.theme;
  const preset = pr.style?.direction;
  const opt = pr.styleOptions ?? {};
  const mode: "dark" | "light" = opt.mode ?? preset?.mode ?? (HEX.test(th.ground) ? (lum(th.ground) < 0.2 ? "dark" : "light") : "dark");
  const dark = mode === "dark";
  const raw: Direction = {
    concept: `${pr.style?.label ?? pr.format.label} house look`, mode,
    palette: {
      ground: opt.ground ?? (HEX.test(th.ground) ? th.ground : dark ? "#07080b" : "#f4f1ea"),
      ink: opt.ink ?? (HEX.test(th.ink) ? th.ink : dark ? "#ecebe6" : "#1b1c20"),
      accent: opt.accent ?? (HEX.test(th.accent) ? th.accent : "#e3a857"),
      accent2: opt.accent2 ?? (HEX.test(th.accent2) ? th.accent2 : "#4fc3d9"),
      dim: preset?.palette?.dim ?? (dark ? "#9aa3b2" : "#6b6f78"),
      grid: preset?.palette?.grid ?? (dark ? "#1b2230" : "#d9d5c8"),
    },
    fonts: {
      caption: opt.font ?? preset?.fonts?.caption ?? "EB Garamond",
      value: opt.font ?? preset?.fonts?.value ?? "EB Garamond",
      label: opt.labelFont ?? preset?.fonts?.label ?? "IBM Plex Mono",
    },
    captionStyle: ((CAPTION_STYLES as readonly string[]).includes(String(opt.captionStyle)) ? opt.captionStyle as Direction["captionStyle"] : undefined) ?? preset?.captionStyle ?? (th.captionStyle === "serif-fill" ? "serif-fill" : "sans-fill"),
    motif: (preset?.motif as Direction["motif"]) ?? "plain",
    drawingNotes: preset?.drawingNotes ?? "",
    at: new Date().toISOString(),
    provider: "style",
  };
  return cleanDirection(raw, raw);
}

const SYSTEM = `You are the art director of a top narrated explainer channel. For ONE video, you choose the visual system every scene will be drawn in, so the look serves THIS script's subject and mood. The craft bar is fixed (thin precise linework, live-drawn diagrams, generous negative space, read-along captions at the top, legible on a phone); the look is not.

Decide from the content:
- mode: "dark" or "light". Space, physics, night, mystery → often dark. History, biology, food, how-to, economics, daily life → often light (paper, clinic, studio). Do not default to dark.
- palette (#rrggbb): ground, ink (main lines/text), accent (the one thing that matters now), accent2 (secondary motion), dim (labels/inactive), grid (quiet guide lines). 4 hues max, chosen for the subject (e.g. parchment + oxblood for medieval history, off-white + teal/coral for biology, slate + amber for engineering).
- fonts: caption (the read-along line), value (headings/numbers in diagrams) from: ${DISPLAY_FONTS.join(", ")}; label (small UPPERCASE annotations) from: ${LABEL_FONTS.join(", ")}.
- captionStyle: "serif-fill" (elegant, essayistic), "sans-fill" (direct, modern), "paper-card" (crisp lower-third paper card with underlined accent cue), or "arcade-outline" (chunky bold pixel/arcade outlined lower-third captions). It should match the caption font.
- motif: the backdrop texture all scenes share: ${MOTIFS.join(", ")}.
- concept: one sentence naming the visual idea ("a 1950s physics textbook come alive", "a field notebook on warm paper").
- drawingNotes: one line of guidance for the diagram artist (motifs to reuse, things to avoid).
Return ONLY JSON: {"concept":"","mode":"dark|light","palette":{"ground":"","ink":"","accent":"","accent2":"","dim":"","grid":""},"fonts":{"caption":"","value":"","label":""},"captionStyle":"","motif":"","drawingNotes":""}`;

export async function directStage(pr: Project, o: { force?: boolean; mode?: "dark" | "light" } = {}): Promise<Direction> {
  const cur = loadDirection(pr);
  if (cur && !o.force && !o.mode) return cur;
  const script = readJson<Script>(pr.p("script.json"));
  const fb = styleDirection(pr);
  // A locked look is the style itself: same on every video, and no AI call is spent choosing it.
  if (pr.style?.direction?.lock) { const d = cleanDirection(fb, fb); writeJson(directionPath(pr), d); return d; }
  const user = `VIDEO: ${script.title}\nHOOK: ${script.hook}\nSCRIPT:\n${script.scenes.map(s => `[${s.id}] ${s.narration}`).join("\n")}\n${o.mode ? `\nThe creator asked for a ${o.mode.toUpperCase()} ground.` : ""}\nReturn ONLY the JSON.`;
  const r = await completeJson(pr.config.providers.llm, { system: SYSTEM, user, mock: () => ({ ...fb, concept: "mock direction" }) }, raw => raw);
  const d = cleanDirection({ ...(r.value as object), provider: r.provider, ...(o.mode ? { mode: o.mode } : {}) }, fb);
  writeJson(directionPath(pr), d);
  return d;
}

/** CSS variables + overrides compose needs for a direction. */
export function directionCss(d: Direction, W = 1080, H = 1920): string {
  const p = d.palette, light = d.mode === "light";
  const cap = d.captionStyle === "serif-fill";
  const land = W > H;
  const motif: Record<string, string> = {
    plain: "",
    "perspective-floor": `background:linear-gradient(180deg,${p.ground} 0%,${p.ground} 62%,${p.grid} 100%)`,
    blueprint: `background-image:repeating-linear-gradient(0deg,${p.grid} 0 1px,transparent 1px 54px),repeating-linear-gradient(90deg,${p.grid} 0 1px,transparent 1px 54px)`,
    "dot-grid": `background-image:radial-gradient(${p.grid} 2px,transparent 2.5px);background-size:54px 54px`,
    "match-pitch": `background:linear-gradient(180deg,#d8d1be 0%,#efeadd 32%,#173252 32.1%,#112640 100%)`,
    "retro-desk": light ? `background:linear-gradient(180deg,${p.ground} 0%,${p.ground} 78%,#d5cfc4 78.2%,#c4bdb0 100%)` : `background:linear-gradient(180deg,#06181a 0%,#0b2b2c 55%,#143937 82%,#3b2919 82.1%,#26190e 100%)`,
    paper: `background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320'><filter id='p'><feTurbulence type='fractalNoise' baseFrequency='.04' numOctaves='3' seed='3'/><feColorMatrix values='0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .28  0 0 0 .10 0'/></filter><rect width='100%' height='100%' filter='url(%23p)'/></svg>")`,
    chalkboard: `background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320'><filter id='c'><feTurbulence type='fractalNoise' baseFrequency='.7' numOctaves='2' seed='9'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0'/></filter><rect width='100%' height='100%' filter='url(%23c)'/></svg>")`,
    starfield: `background-image:radial-gradient(1.5px 1.5px at 12% 18%,${p.dim},transparent),radial-gradient(1px 1px at 72% 34%,${p.dim},transparent),radial-gradient(1.5px 1.5px at 38% 76%,${p.dim},transparent),radial-gradient(1px 1px at 86% 82%,${p.dim},transparent),radial-gradient(1px 1px at 55% 52%,${p.dim},transparent);background-size:540px 640px`,
  };
  return `:root{--ground:${p.ground};--ink:${p.ink};--accent:${p.accent};--accent2:${p.accent2};--dim:${p.dim};--grid:${p.grid};--faint:${p.grid}88;--font-cap:'${d.fonts.caption}';--font-value:'${d.fonts.value}';--font-label:'${d.fonts.label}'}
.gfx{background-color:var(--ground);${motif[d.motif] ?? ""}}
.gfx-in,.gfx-in .serif,.gfx-in [font-family*="Garamond"]{font-family:var(--font-value),Georgia,serif}
.gfx-in .mono,.gfx-in [font-family*="Mono"],.gfx-in [font-family*="mono"]{font-family:var(--font-label),monospace}
.cap.serif-fill,.cap.sans-fill{${land ? `top:44px;bottom:auto;left:160px;right:160px;font-size:${cap ? 46 : 44}px` : `top:300px;bottom:auto;left:130px;right:170px;font-size:${cap ? 60 : 56}px`};font-family:var(--font-cap),${cap ? "Georgia,serif" : "Inter,sans-serif"};font-weight:${cap ? 500 : 600};line-height:1.2;letter-spacing:0;text-transform:none;text-shadow:${light ? "none" : "0 2px 18px rgba(0,0,0,.9)"}}
.cap.serif-fill .w,.cap.sans-fill .w{color:${light ? "#a9a59b" : "#6a6e77"};margin:0 .1em}
.cap.paper-card{${land ? `top:auto;bottom:48px;left:160px;right:160px;max-width:1280px;font-size:38px` : `top:auto;bottom:420px;left:150px;right:150px;max-width:780px;font-size:44px`};width:fit-content;margin:0 auto;background:#faf7f0;color:#14213d;border:3px solid #14213d;border-radius:6px;padding:18px 28px;font-family:var(--font-cap),Inter,sans-serif;font-weight:800;line-height:1.25;letter-spacing:-.01em;text-transform:none;text-shadow:none;box-shadow:0 12px 26px rgba(0,0,0,.32)}
.cap.paper-card .w{color:#14213d;margin:0 .09em;text-decoration:none}
.cap.arcade-outline{${land ? `top:auto;bottom:56px;left:160px;right:160px;font-size:56px` : `top:auto;bottom:452px;left:90px;right:90px;font-size:74px`};font-family:var(--font-cap),'DejaVu Sans Mono',monospace;font-weight:900;line-height:1.06;letter-spacing:.04em;text-transform:uppercase;text-shadow:-4px -4px 0 #070b12,4px -4px 0 #070b12,-4px 4px 0 #070b12,4px 4px 0 #070b12,0 9px 0 #070b12}
.cap.arcade-outline .w{color:#f8fafc;margin:0 .09em}
.cap.arcade-outline .spk-tag{display:block;font-family:var(--font-label),monospace;font-size:24px;font-weight:800;letter-spacing:.14em;margin-bottom:8px;color:#4ade80;text-shadow:0 3px 6px rgba(0,0,0,.95)}
.cap.arcade-outline.spk0 .spk-tag{color:#fb7185}
.cap.arcade-outline.spk1 .spk-tag{color:#4ade80}
.cap.arcade-outline.spk2 .spk-tag{color:#38bdf8}
.cap.arcade-outline.spk3 .spk-tag{color:#fbbf24}
.cap.arcade-outline.spk,.cap.arcade-outline.spk0,.cap.arcade-outline.spk1,.cap.arcade-outline.spk2,.cap.arcade-outline.spk3{border-left:none;padding-left:0}`;
}

/** One paragraph for the diagram writer. */
export function directionBrief(d: Direction | null): string {
  if (!d) return "";
  return `ART DIRECTION FOR THIS VIDEO: ${d.concept}. ${d.mode === "light" ? "LIGHT ground" : "DARK ground"} (var(--ground) ${d.palette.ground}). Colours: var(--ink) ${d.palette.ink} for main lines/text, var(--accent) ${d.palette.accent} for the focus, var(--accent2) ${d.palette.accent2} secondary, var(--dim) ${d.palette.dim} for labels/inactive, var(--grid) ${d.palette.grid} for quiet guide lines. Use these variables, never other hex colours except inside small illustrated objects. Backdrop motif: ${d.motif}.${d.drawingNotes ? ` ${d.drawingNotes}` : ""}`;
}
