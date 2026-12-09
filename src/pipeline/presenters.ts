/**
 * Presenters: an on-screen narrator character, the way the best long-form explainers use a host.
 *
 * Studied from a reference explainer: the host is a FULL-BODY character standing on one side (~1/3 of the frame
 * tall) under a soft spotlight; it is on screen for roughly a quarter of the video, at the moments that talk to the
 * viewer ("let's start…", "imagine…", "here's where it gets strange"), and gone for pure-diagram beats; its face acts
 * (grin, amazed, eyes shut) and its mouth moves with the words; it holds a prop; and at least once it BECOMES the
 * diagram (annotations drawn on its head, hand and feet).
 *
 * So a presenter here is a rigged SVG character (original designs; the engine ships no lookalikes of anyone's
 * characters) or your own full-body cut-out image, driven per scene by a "beat": pose (off | aside | host | subject),
 * mood and gesture. Beats come from the script writer, or from a heuristic when the script has none.
 * Each video varies the art (side, outfit colour, prop, spotlight) from a seed, while the character stays itself.
 *
 * Resolution: project brief `presenter` ("none" or overrides) > settings `presenter` > none.
 * Uploaded images live in ROOT/presenters (gitignored). Use only images you have the rights to.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { createHash } from "node:crypto";
import { ROOT, readJson, round, WORK } from "../lib/util.ts";
import type { Project } from "../project.ts";
import type { Scene, Script, Timing } from "../types.ts";

// ---------------------------------------------------------------- types
export type Pose = "off" | "aside" | "host" | "subject";
export type Mood = "neutral" | "grin" | "amazed" | "thinking" | "wry" | "eyes-closed";
export type Gesture = "none" | "point" | "present";
export interface Beat { pose: Pose; mood?: Mood; gesture?: Gesture; /** word index the gesture lands on */ cue?: number }
export type Side = "left" | "right";
export interface PresenterSetting {
  id: string;
  side: Side | "auto";
  frequency: "rare" | "normal" | "often";
  /** vary outfit colour / prop / spotlight per video (the character itself never changes) */
  vary: boolean;
  /** force a prop (else the character's own, or a per-video pick when vary is on) */
  prop?: Prop;
}
export type Prop = "laptop" | "tablet" | "clipboard" | "mug" | "none";
export interface PresenterDef { id: string; label: string; kind: "character" | "image"; blurb: string; file?: string }

export const POSES: Pose[] = ["off", "aside", "host", "subject"];
export const MOODS: Mood[] = ["neutral", "grin", "amazed", "thinking", "wry", "eyes-closed"];
export const GESTURES: Gesture[] = ["none", "point", "present"];
export const PROPS: Prop[] = ["laptop", "tablet", "clipboard", "mug", "none"];
export const DEFAULT_PRESENTER: PresenterSetting = { id: "none", side: "auto", frequency: "normal", vary: true };
export const SHARE: Record<PresenterSetting["frequency"], number> = { rare: 0.15, normal: 0.28, often: 0.45 };
export const PRESENTER_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const DIR = join(WORK, "presenters");
const IMAGE_EXT = [".png", ".webp", ".jpg", ".jpeg"];

// ---------------------------------------------------------------- characters (original designs)
interface Character {
  label: string; blurb: string; style: "toon" | "chalk";
  skin: string; hair: "swept" | "bun" | "tufts-beard" | "curls" | "none"; hairColor: string;
  top: "hoodie" | "labcoat" | "cardigan" | "none"; topColors: string[]; pants: string; shoes: string;
  glasses: boolean; props: Prop[];
}
const CHARACTERS: Record<string, Character> = {
  dex: { label: "Dex — the engineer", blurb: "Swept hair, round glasses, hoodie, sticker-covered laptop. Science and tech explainers.", style: "toon",
    skin: "#e9b996", hair: "swept", hairColor: "#3b2a20", top: "hoodie", topColors: ["#2c3a2f", "#26303f", "#3a2b3d", "#2f2f33"], pants: "#2a3550", shoes: "#e8e4da", glasses: true, props: ["laptop", "tablet"] },
  nova: { label: "Nova — the physicist", blurb: "Hair in a bun, lab coat, tablet. Physics, chemistry, medicine.", style: "toon",
    skin: "#b97f5c", hair: "bun", hairColor: "#5a2418", top: "labcoat", topColors: ["#1f4f5a", "#3b2a52", "#4f2a2a", "#22303f"], pants: "#22252d", shoes: "#3a2b25", glasses: false, props: ["tablet", "clipboard"] },
  otto: { label: "Otto — the professor", blurb: "Bald with a grey beard, cardigan and a mug. History, economics, slow big ideas.", style: "toon",
    skin: "#f0c8a8", hair: "tufts-beard", hairColor: "#b9b6ae", top: "cardigan", topColors: ["#6b4a2b", "#3f4a5c", "#5a3f45", "#4a5a3f"], pants: "#3a3a40", shoes: "#2a211c", glasses: true, props: ["mug", "clipboard"] },
  juno: { label: "Juno — the field reporter", blurb: "Curly hair, cardigan, clipboard. How-tos, nature, everyday science.", style: "toon",
    skin: "#7a4b33", hair: "curls", hairColor: "#1d1410", top: "cardigan", topColors: ["#b0532c", "#2f6b5a", "#6b2f5a", "#2f4f8a"], pants: "#2b2b33", shoes: "#d9d3c7", glasses: false, props: ["clipboard", "tablet"] },
  chalk: { label: "Chalk — stick narrator", blurb: "A line-drawn stick figure. Matches stickman documentaries.", style: "chalk",
    skin: "none", hair: "none", hairColor: "none", top: "none", topColors: ["var(--ink)"], pants: "none", shoes: "none", glasses: false, props: ["none", "clipboard"] },
};

interface Look { top: string; prop: Prop; side: Side; glow: string }

/** Seeded, stable choice per video. */
function seeded(seed: string, n: number, salt: string) { return parseInt(createHash("sha1").update(seed + ":" + salt).digest("hex").slice(0, 8), 16) % n; }

export function lookFor(c: Character, s: PresenterSetting, seed: string): Look {
  const side: Side = s.side === "auto" ? (seeded(seed, 10, "side") < 7 ? "left" : "right") : s.side;
  const top = s.vary ? c.topColors[seeded(seed, c.topColors.length, "top")] : c.topColors[0];
  const prop = s.prop ?? (s.vary ? c.props[seeded(seed, c.props.length, "prop")] : c.props[0]);
  const glow = s.vary && seeded(seed, 3, "glow") === 0 ? "var(--accent)" : "var(--accent2)";
  return { top, prop, side, glow };
}

// Rig coordinates: viewBox 0 0 400 1000, feet at y≈985. "near" arm = viewer's right (towards the diagram before mirroring).
export const RIG = { w: 400, h: 1000, head: [200, 190], top: [200, 92], eyes: [200, 188], hand: [300, 565], feet: [200, 982], shoulder: [278, 315] } as const;
const OL = `stroke="#0d0f13" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;

function propSvg(p: Prop, chalk: boolean): string {
  const ink = chalk ? `fill="none" stroke="var(--ink)" stroke-width="5"` : OL;
  switch (p) {
    case "laptop": return `<g id="pr-prop"><rect x="38" y="470" width="96" height="150" rx="10" fill="#c9ccd2" ${ink}/><circle cx="66" cy="510" r="11" fill="#e3a857"/><rect x="88" y="530" width="28" height="18" rx="4" fill="#7fd0e0"/><circle cx="72" cy="575" r="9" fill="#d0647a"/><rect x="96" y="580" width="22" height="22" rx="11" fill="#8fbf6a"/><path d="M56 548 l10 -6 l10 6 l-10 6z" fill="#6a7ad0"/></g>`;
    case "tablet": return `<g id="pr-prop"><rect x="44" y="480" width="86" height="124" rx="10" fill="#15181f" ${ink}/><rect x="52" y="490" width="70" height="104" rx="4" fill="#7fd0e0" opacity=".55"/><path d="M58 570 l14 -18 l12 10 l16 -24 l14 14" fill="none" stroke="#0d0f13" stroke-width="4"/></g>`;
    case "clipboard": return `<g id="pr-prop"><rect x="40" y="470" width="92" height="140" rx="6" fill="#9a6b3f" ${ink}/><rect x="50" y="486" width="72" height="116" fill="#f2efe6"/><rect x="68" y="462" width="36" height="16" rx="4" fill="#8a8f99"/><path d="M58 512h54M58 530h54M58 548h40M58 566h50" stroke="#8a8f99" stroke-width="4"/></g>`;
    case "mug": return `<g id="pr-prop"><rect x="72" y="540" width="54" height="62" rx="8" fill="#e8e4da" ${ink}/><path d="M126 554 q20 0 20 18 q0 18 -20 18" fill="none" stroke="#0d0f13" stroke-width="6"/><path d="M84 528 q6 -12 0 -22 M104 528 q6 -12 0 -22" stroke="#8a8f99" stroke-width="3" fill="none"/></g>`;
    default: return "";
  }
}

function hairSvg(c: Character): string {
  const f = `fill="${c.hairColor}" ${OL}`;
  switch (c.hair) {
    case "swept": return `<path d="M124 186 C112 110 160 78 214 84 C262 88 292 118 280 176 C270 150 246 136 222 140 C238 124 230 112 212 116 C186 120 160 132 146 160 Z" ${f}/>`;
    case "bun": return `<circle cx="200" cy="92" r="34" ${f}/><path d="M124 196 C116 120 160 100 200 100 C246 100 288 122 276 196 C266 160 240 140 200 138 C160 140 134 160 124 196 Z" ${f}/>`;
    case "tufts-beard": return `<path d="M124 170 q-14 22 4 40 q6 -24 8 -40z M276 170 q14 22 -4 40 q-6 -24 -8 -40z" ${f}/><path d="M144 222 C150 290 250 290 256 222 C240 250 160 250 144 222 Z" ${f}/><path d="M176 230 q24 -12 48 0" fill="none" stroke="${c.hairColor}" stroke-width="10" stroke-linecap="round"/>`;
    case "curls": return `<g ${f}>${[[140, 150], [162, 118], [196, 104], [232, 112], [260, 140], [272, 176], [128, 182]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="30"/>`).join("")}</g>`;
    default: return "";
  }
}

function topSvg(c: Character, color: string): string {
  const f = `fill="${color}" ${OL}`;
  if (c.top === "labcoat") return `<path d="M122 300 Q200 282 278 300 L300 700 L100 700 Z" fill="#e9ecef" ${OL}/><path d="M168 296 L200 420 L232 296 Z" fill="${color}" ${OL}/><path d="M200 420 L200 700" stroke="#b8bdc6" stroke-width="4"/><rect x="236" y="460" width="40" height="8" rx="3" fill="#e3a857"/>`;
  if (c.top === "cardigan") return `<path d="M122 300 Q200 282 278 300 L292 610 L108 610 Z" ${f}/><path d="M176 298 L200 380 L224 298" fill="#e8e4da" ${OL}/>${[420, 470, 520, 570].map(y => `<circle cx="206" cy="${y}" r="6" fill="#e8e4da"/>`).join("")}<path d="M200 380 L200 610" stroke="#0d0f13" stroke-width="4"/>`;
  return `<path d="M122 304 Q200 280 278 304 L292 612 L108 612 Z" ${f}/><path d="M150 300 Q200 350 250 300" fill="none" stroke="#0d0f13" stroke-width="5"/><path d="M186 330 v40 M214 330 v40" stroke="#e8e4da" stroke-width="4"/><path d="M146 500 h108 v60 h-108 z" fill="none" stroke="#0d0f13" stroke-width="4" opacity=".5"/>`;
}

function mouthSvg(chalk: boolean): string {
  const s = chalk ? "var(--ink)" : "#0d0f13";
  // One group per mood (only one visible); #pr-jaw opens on every spoken word.
  return `<g id="pr-mouth">
<path class="pr-m pr-m-neutral" d="M184 236 Q200 248 216 236" fill="none" stroke="${s}" stroke-width="5" stroke-linecap="round"/>
<g class="pr-m pr-m-grin" opacity="0"><path d="M172 228 Q200 266 228 228 Z" fill="#3a1414" stroke="${s}" stroke-width="5" stroke-linejoin="round"/><path d="M178 232 L222 232 L218 242 L182 242 Z" fill="#f4f1ea"/></g>
<ellipse class="pr-m pr-m-amazed" opacity="0" cx="200" cy="242" rx="13" ry="17" fill="#3a1414" stroke="${s}" stroke-width="5"/>
<path class="pr-m pr-m-thinking" opacity="0" d="M186 242 L216 236" fill="none" stroke="${s}" stroke-width="5" stroke-linecap="round"/>
<path class="pr-m pr-m-wry" opacity="0" d="M182 240 Q200 244 220 230" fill="none" stroke="${s}" stroke-width="5" stroke-linecap="round"/>
<ellipse id="pr-jaw" cx="200" cy="244" rx="14" ry="10" fill="${chalk ? "var(--ink)" : "#3a1414"}" transform="scale(1,0.05)" style="transform-origin:200px 240px;transform-box:view-box"/>
</g>`;
}

/** The full rig as SVG (viewBox 0 0 400 1000). Mirrored when standing on the right so it always faces the diagram. */
export function rigSvg(id: string, look: Look): string {
  const c = CHARACTERS[id];
  const chalk = c.style === "chalk";
  const body = chalk
    ? `<g fill="none" stroke="var(--ink)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
<path d="M200 272 L200 600 M200 600 L156 960 M200 600 L244 960 M156 960 l-30 6 M244 960 l30 6"/>
<path d="M122 318 L278 318 M122 318 L100 560"/></g>
<g id="pr-arm-near"><path d="M278 318 L300 565" fill="none" stroke="var(--ink)" stroke-width="8" stroke-linecap="round"/></g>
<g id="pr-head"><circle cx="200" cy="190" r="80" fill="var(--ground)" stroke="var(--ink)" stroke-width="8"/>`
    : `<g id="pr-legs"><rect x="150" y="590" width="48" height="350" rx="16" fill="${c.pants}" ${OL}/><rect x="202" y="590" width="48" height="350" rx="16" fill="${c.pants}" ${OL}/>
<ellipse cx="166" cy="958" rx="44" ry="22" fill="${c.shoes}" ${OL}/><ellipse cx="236" cy="958" rx="44" ry="22" fill="${c.shoes}" ${OL}/></g>
<g id="pr-torso" style="transform-origin:200px 600px;transform-box:view-box">
<g id="pr-arm-far"><rect x="98" y="300" width="46" height="250" rx="22" fill="${c.top === "labcoat" ? "#e9ecef" : look.top}" ${OL} transform="rotate(8 122 315)"/><circle cx="104" cy="560" r="22" fill="${c.skin}" ${OL}/></g>
${topSvg(c, look.top)}
<rect x="186" y="262" width="28" height="40" fill="${c.skin}" ${OL}/>
</g>
<g id="pr-arm-near"><rect x="256" y="300" width="46" height="250" rx="22" fill="${c.top === "labcoat" ? "#e9ecef" : look.top}" ${OL} transform="rotate(-5 278 315)"/><circle cx="300" cy="566" r="22" fill="${c.skin}" ${OL}/></g>
<g id="pr-head"><ellipse cx="124" cy="196" rx="14" ry="20" fill="${c.skin}" ${OL}/><ellipse cx="276" cy="196" rx="14" ry="20" fill="${c.skin}" ${OL}/>
<ellipse cx="200" cy="190" rx="76" ry="86" fill="${c.skin}" ${OL}/>`;
  const eyes = chalk
    ? `<g class="pr-eye" style="transform-origin:176px 186px;transform-box:view-box"><circle cx="176" cy="186" r="9" fill="var(--ink)"/></g><g class="pr-eye" style="transform-origin:224px 186px;transform-box:view-box"><circle cx="224" cy="186" r="9" fill="var(--ink)"/></g>`
    : `<g class="pr-eye" style="transform-origin:172px 188px;transform-box:view-box"><ellipse cx="172" cy="188" rx="14" ry="17" fill="#f6f4ee" ${OL}/><circle class="pr-pupil" cx="176" cy="190" r="7" fill="#15110e"/></g>
<g class="pr-eye" style="transform-origin:228px 188px;transform-box:view-box"><ellipse cx="228" cy="188" rx="14" ry="17" fill="#f6f4ee" ${OL}/><circle class="pr-pupil" cx="232" cy="190" r="7" fill="#15110e"/></g>`;
  const brows = `<path id="pr-brow-far" d="M156 158 Q172 150 188 156" fill="none" stroke="${chalk ? "var(--ink)" : c.hair === "tufts-beard" ? c.hairColor : "#2a1d15"}" stroke-width="7" stroke-linecap="round" style="transform-origin:172px 156px;transform-box:view-box"/>
<path id="pr-brow-near" d="M212 156 Q228 150 244 158" fill="none" stroke="${chalk ? "var(--ink)" : c.hair === "tufts-beard" ? c.hairColor : "#2a1d15"}" stroke-width="7" stroke-linecap="round" style="transform-origin:228px 156px;transform-box:view-box"/>`;
  const glasses = c.glasses ? `<g fill="none" stroke="#1d1d22" stroke-width="5"><circle cx="172" cy="188" r="24"/><circle cx="228" cy="188" r="24"/><path d="M196 186 h8 M148 184 l-22 -6 M252 184 l22 -6"/></g>` : "";
  const nose = chalk ? "" : `<path d="M200 196 q8 14 -4 20" fill="none" stroke="#0d0f13" stroke-width="4" stroke-linecap="round" opacity=".6"/>`;
  const inner = `${body}${eyes}${brows}${glasses}${nose}${hairSvg(c)}${mouthSvg(chalk)}</g>${propSvg(look.prop, chalk)}`;
  const flip = look.side === "right" ? ` transform="translate(400 0) scale(-1 1)"` : "";
  return `<svg viewBox="0 0 400 1000" width="400" height="1000" style="overflow:visible"><g id="pr-rig"${flip}>${inner}</g></svg>`;
}

/** A standalone preview (for the app's picker) with the theme colours inlined. */
export function presenterPreviewSvg(id: string, seed = "preview", s: Partial<PresenterSetting> = {}) {
  if (!CHARACTERS[id]) return null;
  const look = lookFor(CHARACTERS[id], cleanPresenter({ ...s, id, side: "left" }), seed);
  // Concrete colours (no CSS variables) so any SVG renderer, including the app's, can draw it.
  const vars: Record<string, string> = { ground: "#07080b", ink: "#ecebe6", accent: "#e3a857", accent2: "#7fd0e0" };
  return rigSvg(id, look).replace('<svg viewBox', '<svg xmlns="http://www.w3.org/2000/svg" viewBox').replace(/var\(--(ground|ink|accent2|accent)\)/g, (_, k) => vars[k]);
}

// ---------------------------------------------------------------- library (built-ins + uploads)
const imageFile = (id: string) => IMAGE_EXT.map(e => join(DIR, id + e)).find(existsSync);

export function listPresenters(): PresenterDef[] {
  const builtins: PresenterDef[] = Object.entries(CHARACTERS).map(([id, c]) => ({ id, label: c.label, kind: "character", blurb: c.blurb }));
  const uploads: PresenterDef[] = existsSync(DIR) ? readdirSync(DIR).filter(f => IMAGE_EXT.includes(extname(f).toLowerCase())).sort().map(f => {
    const id = f.slice(0, -extname(f).length);
    return { id, label: id, kind: "image" as const, blurb: "Your image (full-body cut-out works best)", file: join(DIR, f) };
  }).filter(p => PRESENTER_ID.test(p.id) && !CHARACTERS[p.id]) : [];
  return [...builtins, ...uploads];
}

export function addPresenter(id: string, bytes: Buffer, ext: string) {
  const e = ext.toLowerCase().replace(/^\.?/, ".").replace(".jpeg", ".jpg");
  if (!PRESENTER_ID.test(id)) throw new Error("Presenter name: lowercase letters, digits and dashes (max 32).");
  if (CHARACTERS[id]) throw new Error(`"${id}" is a built-in presenter; pick another name.`);
  if (!IMAGE_EXT.includes(e)) throw new Error("Use a PNG, WebP or JPG image (a full-body PNG with a transparent background looks best).");
  if (bytes.length > 8 << 20) throw new Error("Image is over 8 MB.");
  mkdirSync(DIR, { recursive: true });
  for (const x of IMAGE_EXT) rmSync(join(DIR, id + x), { force: true });
  writeFileSync(join(DIR, id + e), bytes);
  return id;
}
export function removePresenter(id: string) {
  if (!PRESENTER_ID.test(id) || CHARACTERS[id]) throw new Error("Only your own presenters can be removed.");
  for (const x of IMAGE_EXT) rmSync(join(DIR, id + x), { force: true });
}
export const presenterImage = (id: string) => (PRESENTER_ID.test(id) && !CHARACTERS[id] ? imageFile(id) ?? null : null);

// ---------------------------------------------------------------- settings
export function cleanPresenter(p: any, base: PresenterSetting = DEFAULT_PRESENTER): PresenterSetting {
  const out: PresenterSetting = { ...base };
  if (p?.id !== undefined && (p.id === "none" || PRESENTER_ID.test(String(p.id)))) out.id = String(p.id);
  if (["left", "right", "auto"].includes(p?.side)) out.side = p.side;
  if (["rare", "normal", "often"].includes(p?.frequency)) out.frequency = p.frequency;
  if (typeof p?.vary === "boolean") out.vary = p.vary;
  if (p?.prop === null) delete out.prop; else if (PROPS.includes(p?.prop)) out.prop = p.prop;
  return out;
}

export interface ActivePresenter extends PresenterSetting { def: PresenterDef; look: Look }
/** The presenter in effect for a project, or null. */
export function presenterFor(pr: Project): ActivePresenter | null {
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ presenter?: any }>(pr.p("brief.json")) : {};
  if (brief.presenter === "none") return null;
  const s = cleanPresenter(brief.presenter ?? undefined, cleanPresenter(pr.config.presenter));
  if (s.id === "none") return null;
  const def = listPresenters().find(p => p.id === s.id);
  if (!def) return null;
  const c = CHARACTERS[def.id];
  const look: Look = c ? lookFor(c, s, pr.slug) : { top: "", prop: "none", side: s.side === "auto" ? (seeded(pr.slug, 10, "side") < 7 ? "left" : "right") : s.side, glow: "var(--accent2)" };
  return { ...s, def, look };
}

// ---------------------------------------------------------------- beats
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean);

/** Heuristic beats for scripts that don't plan the presenter: the moments that talk to the viewer. */
export function planBeats(script: Script, frequency: PresenterSetting["frequency"]): Beat[] {
  const n = script.scenes.length;
  const target = Math.max(1, Math.round(n * SHARE[frequency]));
  const score = script.scenes.map((sc, i) => {
    const t = sc.narration.toLowerCase();
    let s = 0;
    if (/\b(let's|let us|imagine|picture this|here's|here is|think about|ask yourself)\b/.test(t)) s += 3;
    if (/\b(you|your|you're)\b/.test(t)) s += 1.5;
    if (/\b(but|why|so|strange|weird|incredible|real|surprising|turns out)\b/.test(t)) s += 1;
    if (/\b(your (head|feet|body|hand|hands|eyes|brain)|you're standing|stand)\b/.test(t)) s += 3;
    if (i === 0) s -= 2;                         // the opening frame belongs to the hook diagram
    if (i === n - 1) s += 1.5;                   // sign-off
    return { i, s };
  });
  const pick = new Set(score.filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, target).map(x => x.i));
  return script.scenes.map((sc, i) => {
    if (!pick.has(i)) return { pose: "off" };
    const t = sc.narration.toLowerCase();
    const subject = /\b(your (head|feet|body|hand|hands|eyes|brain)|you're standing)\b/.test(t);
    const mood: Mood = /\?/.test(sc.narration) ? "thinking" : /\b(strange|weird|incredible|enormous|real|wild|insane)\b|!/.test(t) ? "amazed" : /\b(let's|simple|easy|here's)\b/.test(t) ? "grin" : i === n - 1 ? "wry" : "neutral";
    const ws = words(sc.narration);
    const cue = Math.max(0, ws.findIndex(w => /^(this|here|look|that|these|imagine|picture)/i.test(w)));
    return { pose: subject ? "subject" : i === n - 1 ? "host" : "aside", mood, gesture: subject || cue > 0 ? "point" : "present", cue };
  });
}

/** Clean an LLM-written beat. */
export function cleanBeat(b: any, nWords: number): Beat | undefined {
  if (!b || typeof b !== "object" || !POSES.includes(b.pose)) return undefined;
  const out: Beat = { pose: b.pose };
  if (MOODS.includes(b.mood)) out.mood = b.mood;
  if (GESTURES.includes(b.gesture)) out.gesture = b.gesture;
  if (Number.isInteger(b.cue) && b.cue >= 0 && b.cue < nWords) out.cue = b.cue;
  return out;
}

export const beatsPath = (pr: Project) => pr.p("beats.json");
interface BeatsFile { scenes: Record<string, Beat>; narration: Record<string, string>; provider: string; at: string }

/**
 * Beats in effect: the script's own (if the writer planned any) > the presenter director's plan (beats.json; a scene
 * whose narration changed since falls back) > the heuristic.
 */
export function beatsFor(pr: Project, script: Script): Beat[] {
  const p = presenterFor(pr);
  if (!p) return script.scenes.map(() => ({ pose: "off" }));
  const own = script.scenes.map(sc => cleanBeat((sc as Scene & { presenter?: unknown }).presenter, words(sc.narration).length));
  if (own.some(Boolean)) return own.map(b => b ?? { pose: "off" });
  const heur = planBeats(script, p.frequency);
  if (!existsSync(beatsPath(pr))) return heur;
  const f = readJson<BeatsFile>(beatsPath(pr));
  return script.scenes.map((sc, i) => (f.scenes[sc.id] && f.narration[sc.id] === sc.narration ? f.scenes[sc.id] : heur[i]));
}

const DIRECTOR = `You direct the on-screen host of a narrated explainer video, the way the best channels use a presenter character. The host is a full-body character standing to one side; diagrams fill the rest of the frame.
Stage the host scene by scene:
- pose "off" (pure diagram), "aside" (standing small at the side, commenting), "host" (bigger, addressing the viewer directly — openings of new sections, the sign-off), "subject" (the character IS the diagram: only when the narration is about the viewer's own body or position — e.g. "your head ages faster than your feet"; at most one or two per video, and only if the script supports it).
- The host appears on roughly SHARE of scenes: at moments that talk to the viewer ("let's", "imagine", "here's the strange part", a question, a punchline, the sign-off). Pure mechanism/data scenes are "off" so the diagram has the frame. Appear in runs of 1-3 scenes, not scattered single frames. Usually not in scene 1 (the hook diagram owns the first frame).
- mood (acting, vary it like a performer): neutral, grin, amazed, thinking, wry, eyes-closed. Match the line: a question → thinking; a reveal or big number → amazed; "let's start simple" → grin; an ironic understatement → wry; savoring a beautiful idea → eyes-closed. Never the same mood three times running.
- gesture: point (at the diagram, on the word that names the thing), present (open hand toward the diagram), none. cue = the index of the word the gesture lands on (words are numbered from 0 per scene).
Return ONLY JSON: {"scenes":[{"id":"s1","pose":"off"},{"id":"s3","pose":"aside","mood":"grin","gesture":"present","cue":2}]} — one entry per scene.`;

/** Have the presenter director stage the host for this script (beats.json). */
export async function directPresenter(pr: Project, script: Script, force = false): Promise<Beat[]> {
  const p = presenterFor(pr);
  if (!p) return script.scenes.map(() => ({ pose: "off" }));
  if (!force && existsSync(beatsPath(pr))) {
    const f = readJson<BeatsFile>(beatsPath(pr));
    if (script.scenes.every(sc => f.narration[sc.id] === sc.narration)) return beatsFor(pr, script);
  }
  const user = `HOST: ${p.def.label}\nSCRIPT (${script.scenes.length} scenes):\n${script.scenes.map(sc => `[${sc.id}] ${words(sc.narration).map((w, k) => `${k}:${w}`).join(" ")}`).join("\n")}\n\nReturn ONLY the JSON.`;
  const { completeJson } = await import("../providers/llm.ts");
  const r = await completeJson(pr.config.providers.llm, { system: DIRECTOR.replace("SHARE", `${Math.round(SHARE[p.frequency] * 100)}%`), user, mock: () => ({ scenes: planBeats(script, p.frequency).map((b, i) => ({ id: script.scenes[i].id, ...b })) }) }, raw => {
    const arr = (raw as any)?.scenes;
    if (!Array.isArray(arr)) throw new Error("Invalid beats JSON: missing scenes");
    return arr;
  });
  const scenes: Record<string, Beat> = {}, narration: Record<string, string> = {};
  for (const sc of script.scenes) {
    const raw = r.value.find((x: any) => x?.id === sc.id);
    scenes[sc.id] = cleanBeat(raw, words(sc.narration).length) ?? { pose: "off" };
    narration[sc.id] = sc.narration;
  }
  writeFileSync(beatsPath(pr), JSON.stringify({ scenes, narration, provider: r.provider, at: new Date().toISOString() } satisfies BeatsFile, null, 2));
  return beatsFor(pr, script);
}

// ---------------------------------------------------------------- layout
/** Where the rig stands for a pose: feet point and height on the 1080x1920 frame. */
export function poseBox(pose: Pose, side: Side) {
  const h = pose === "subject" ? 980 : pose === "host" ? 860 : 640;
  const cx = pose === "subject" ? 330 : pose === "host" ? 300 : 230;
  const x = side === "left" ? cx : 1080 - cx, feetY = 1500;
  const k = h / RIG.h;
  const left = x - (RIG.w / 2) * k, top = feetY - RIG.feet[1] * k;
  const pt = (p: readonly [number, number] | readonly number[]) => [Math.round(side === "left" ? left + p[0] * k : left + (RIG.w - p[0]) * k), Math.round(top + p[1] * k)];
  return { k: round(k), left: round(left), top: round(top), box: { x: Math.round(left + 60 * k), y: Math.round(top + 90 * k), w: Math.round(280 * k), h: Math.round(900 * k) },
    anchors: { headTop: pt(RIG.top), head: pt(RIG.head), eyes: pt(RIG.eyes), hand: pt(RIG.hand), feet: pt(RIG.feet) } };
}

/** What the diagram writer must know about the presenter in one scene ("" when it is off). */
export function presenterBrief(pr: Project, script: Script, sceneId: string): string {
  const p = presenterFor(pr);
  if (!p) return "";
  const i = script.scenes.findIndex(s => s.id === sceneId);
  const b = beatsFor(pr, script)[i];
  if (!b || b.pose === "off") return "";
  const L = poseBox(b.pose, p.look.side), bx = L.box, a = L.anchors;
  const clear = `The presenter (a full-body narrator character) stands on the ${p.look.side} in this scene, occupying x ${bx.x}-${bx.x + bx.w}, y ${bx.y}-${bx.y + bx.h}. Keep that box clear of text and key objects and compose the diagram in the remaining space (mostly the ${p.look.side === "left" ? "right" : "left"} side).`;
  if (b.pose !== "subject") return `PRESENTER: ${clear}${b.gesture === "point" ? ` The presenter points toward the diagram around word ${b.cue ?? 0}: reveal the thing being pointed at then.` : ""}`;
  return `PRESENTER IS THE SUBJECT: ${clear} The narration is about the viewer's own body, so use the presenter as the diagram: annotate their body with thin leader lines and labels. Screen points: top of head (${a.headTop}), head centre (${a.head}), eyes (${a.eyes}), hand (${a.hand}), feet (${a.feet}). E.g. small clocks or values beside the head and the feet, a dimension line from feet to head on the far side.`;
}

/** Fingerprint for the build graph. */
export function presenterKey(pr: Project): unknown {
  const p = presenterFor(pr);
  if (!p) return null;
  const f = p.def.file && existsSync(p.def.file) ? statSync(p.def.file) : null;
  return { s: { ...p, def: p.def.id }, art: CHARACTERS[p.def.id] ?? (f ? [f.size, f.mtimeMs] : null), v: 2 };
}

/** Talk segments: words closer than `gap` seconds belong to one stretch of speech. */
export function talkSegments(ws: { start: number; end: number }[], gap = 0.35): [number, number][] {
  const out: [number, number][] = [];
  for (const w of ws) {
    const last = out[out.length - 1];
    if (last && w.start - last[1] <= gap) last[1] = Math.max(last[1], w.end);
    else out.push([w.start, w.end]);
  }
  return out;
}

// ---------------------------------------------------------------- performance (HTML/CSS/GSAP for compose)
export function presenterLayer(pr: Project, script: Script, timing: Timing, vdir: string): { html: string; css: string; js: string[] } {
  const p = presenterFor(pr);
  if (!p) return { html: "", css: "", js: [] };
  const beats = beatsFor(pr, script);
  if (beats.every(b => b.pose === "off")) return { html: "", css: "", js: [] };
  const side = p.look.side, dir = side === "left" ? -1 : 1;
  const isRig = p.def.kind === "character";
  let inner: string;
  if (isRig) inner = rigSvg(p.def.id, p.look);
  else {
    const name = `presenter${extname(p.def.file!).toLowerCase()}`;
    copyFileSync(p.def.file!, join(vdir, "assets", name));
    inner = `<img src="assets/${name}" alt="" style="position:absolute;left:0;top:0;width:400px;height:1000px;object-fit:contain;object-position:50% 100%${side === "right" ? ";transform:scaleX(-1)" : ""}" />`;
  }
  const js: string[] = [`tl.set("#pres", {opacity:0}, 0);`];
  const at = (t: number) => round(Math.max(0, t));
  let prev: Beat = { pose: "off" };
  script.scenes.forEach((sc, i) => {
    const b = beats[i], tm = timing.scenes[i];
    const s = tm.start, e = tm.start + tm.duration;
    if (b.pose === "off") {
      if (prev.pose !== "off") js.push(`tl.to("#pres", {opacity:0, x:"+=${dir * 50}", duration:.3, ease:"power2.in"}, ${at(s - 0.05)});`, `tl.to("#pres-glow", {opacity:0, duration:.3}, ${at(s - 0.05)});`);
      prev = b; return;
    }
    const L = poseBox(b.pose, side);
    if (prev.pose === "off") {
      // Enter from the side (scene 1 must be fully drawn on frame 0, so no entrance there).
      if (i === 0) js.push(`tl.set("#pres", {x:${L.left}, y:${L.top}, scale:${L.k}, opacity:1}, 0);`);
      else js.push(`tl.fromTo("#pres", {x:${L.left + dir * 70}, y:${L.top}, scale:${L.k}, opacity:0}, {x:${L.left}, opacity:1, duration:.5, ease:"power3.out"}, ${at(s + 0.05)});`);
      js.push(`tl.to("#pres-glow", {opacity:1, duration:.5}, ${at(s)});`);
    } else if (prev.pose !== b.pose) js.push(`tl.to("#pres", {x:${L.left}, y:${L.top}, scale:${L.k}, duration:.7, ease:"sine.inOut"}, ${at(s)});`);
    // Spotlight follows the pose.
    js.push(`tl.to("#pres-glow", {left:${Math.round(L.left + 200 * L.k - 300)}, top:${Math.round(L.top + 520 * L.k - 420)}, scale:${round(L.k / 0.64)}, duration:.6, ease:"sine.inOut"}, ${at(s)});`);
    if (isRig) {
      const mood = b.mood ?? "neutral";
      js.push(`tl.set("#pres .pr-m", {opacity:0}, ${at(s)});`, `tl.set("#pres .pr-m-${mood === "eyes-closed" ? "neutral" : mood}", {opacity:1}, ${at(s)});`);
      js.push(`tl.to("#pres .pr-eye", {scaleY:${mood === "eyes-closed" ? 0.12 : mood === "amazed" ? 1.15 : 1}, duration:.2}, ${at(s)});`);
      const bf = mood === "amazed" ? -10 : mood === "thinking" ? 2 : mood === "wry" ? 4 : 0, bn = mood === "amazed" ? -10 : mood === "thinking" ? -10 : mood === "wry" ? -6 : 0;
      js.push(`tl.to("#pr-brow-far", {y:${bf}, duration:.25}, ${at(s)});`, `tl.to("#pr-brow-near", {y:${bn}, rotation:${mood === "thinking" ? -8 : 0}, duration:.25}, ${at(s)});`);
      // Look toward the diagram, glance at the viewer on "you".
      js.push(`tl.to("#pres .pr-pupil", {x:${mood === "eyes-closed" ? 0 : 3}, duration:.3}, ${at(s)});`);
      // Lip sync on every word of this scene; blinks; breathing.
      const ws = timing.words.filter(w => w.start >= s - 0.01 && w.start < e - 0.01);
      for (const w of ws) {
        const open = round(Math.min(0.11, Math.max(0.05, (w.end - w.start) * 0.45)));
        js.push(`tl.to("#pr-jaw", {scaleY:${(0.6 + ((w.text.length * 7) % 40) / 100).toFixed(2)}, duration:${open}, ease:"power1.out"}, ${at(w.start)});`);
        js.push(`tl.to("#pr-jaw", {scaleY:.05, duration:.07, ease:"power1.in"}, ${at(Math.max(w.start + open, w.end - 0.07))});`);
      }
      if (mood !== "eyes-closed") for (let t = s + 1.2 + (i % 3) * 0.4; t < e - 0.4; t += 2.6 + (i % 4) * 0.5) js.push(`tl.to("#pres .pr-eye", {scaleY:.1, duration:.07, yoyo:true, repeat:1}, ${at(t)});`);
      if (p.def.id !== "chalk") js.push(`tl.fromTo("#pr-torso", {scaleY:1}, {scaleY:1.012, duration:${round(Math.max(0.6, (e - s) / 2))}, yoyo:true, repeat:1, ease:"sine.inOut"}, ${at(s)});`);
      // Gesture on its cue word.
      const g = b.gesture ?? "none";
      if (g !== "none") {
        const cueT = ws[Math.min(ws.length - 1, b.cue ?? 0)]?.start ?? s + 0.3;
        const ang = g === "point" ? -100 : -55;
        js.push(`tl.to("#pr-arm-near", {rotation:${ang}, svgOrigin:"${RIG.shoulder[0]} ${RIG.shoulder[1]}", duration:.35, ease:"power3.out"}, ${at(cueT)});`);
        js.push(`tl.to("#pr-arm-near", {rotation:0, svgOrigin:"${RIG.shoulder[0]} ${RIG.shoulder[1]}", duration:.45, ease:"power2.inOut"}, ${at(Math.max(cueT + 1.2, e - 0.6))});`);
      }
    } else {
      // A still image: lift while speaking, settle in pauses.
      for (const [a, z] of talkSegments(timing.words.filter(w => w.start >= s && w.start < e))) {
        js.push(`tl.to("#pres-in", {y:-8, duration:.25, ease:"sine.out"}, ${at(a)});`, `tl.to("#pres-in", {y:0, duration:.35, ease:"sine.inOut"}, ${at(Math.max(a + 0.25, z))});`);
      }
    }
    prev = b;
  });
  const css = `#pres{position:absolute;left:0;top:0;width:400px;height:1000px;transform-origin:0 0;z-index:4;pointer-events:none}
#pres-in{position:absolute;inset:0}
#pres-glow{position:absolute;left:0;top:0;width:600px;height:840px;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb, ${p.look.glow} 26%, transparent),transparent);opacity:0;z-index:3;transform-origin:50% 50%;pointer-events:none}`;
  const html = `<div id="pres-glow"></div><div id="pres"><div id="pres-in">${inner}</div></div>`;
  return { html, css, js };
}
