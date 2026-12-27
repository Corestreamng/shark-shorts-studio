/**
 * Code-drawn motion graphics: for styles with `graphics: "code"`, every scene's visual is an animated diagram that the
 * LLM writes as SVG/HTML + a GSAP timeline fragment, keyed to the WORDS of that scene's narration (not seconds), so it
 * stays in sync after any re-voicing. The result is plain data (assets/<scene>.graphic.json) that compose embeds.
 *
 * Safety/determinism: the code runs inside the renderer's page, so it is linted: no network, no timers, no randomness,
 * no clock, no DOM escapes, bounded size; it must parse; ids/selectors are scoped to the scene.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, ROOT, writeJson } from "../lib/util.ts";
import { completeJson } from "../providers/llm.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";
import { presenterBrief } from "./presenters.ts";
import { directionBrief, loadDirection, styleDirection, type Direction } from "./direction.ts";
import { extractStyleGrammar, isGroundPolarityMatch, styleLockSheet, type StyleGrammar } from "../styles/grammar.ts";
import { synthesizeSceneGraphic } from "./scene-synth.ts";
import { explainerRoot, repoStyle } from "../explainer/repo.ts";

export interface Graphic { html: string; js: string; notes?: string; at: string; provider: string }

export const graphicPath = (pr: Project, sceneId: string) => pr.p("assets", `${sceneId}.graphic.json`);
export const loadGraphic = (pr: Project, sceneId: string): Graphic | null => {
  const p = graphicPath(pr, sceneId);
  if (!existsSync(p)) return null;
  const g = readJson<Graphic>(p);
  return { ...g, js: sanitizeGraphicJs(g.js) };
};
export const usesCodeGraphics = (pr: Project) => pr.style?.graphics === "code";

const FORBIDDEN: [RegExp, string][] = [
  [/<\s*script/i, "no <script> tags (put code in js)"],
  [/<\s*(iframe|object|embed|link|meta|base|style)\b/i, "no iframe/object/embed/link/meta/base/style tags (use inline style attributes)"],
  [/\bon[a-z]+\s*=/i, "no inline event handlers"],
  [/(https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/i, "no external URLs (everything must be drawn in code)"],
  [/javascript:/i, "no javascript: URLs"],
  [/\b(fetch|XMLHttpRequest|WebSocket|import\s*\(|require\s*\(|eval\s*\(|Function\s*\(|setTimeout|setInterval|requestAnimationFrame|localStorage|sessionStorage|document\.cookie|window\.|globalThis|parent\.|top\.)/, "no network, timers, eval or global access"],
  [/\bMath\.random\b|\bDate\b|performance\.now/, "must be deterministic (no Math.random, Date or performance.now)"],
  [/\bwhile\s*\(/, "no while loops (use bounded for loops)"],
];

/** Lint the LLM output. Returns problems (empty = OK). */
export function lintGraphic(
  g: { html: string; js: string },
  nWords: number,
  opts: { grammar?: StyleGrammar; topicText?: string } = {},
): string[] {
  const out: string[] = [];
  const both = `${g.html}\n${g.js}`;
  if (!g.html.trim()) out.push("html is empty");
  if (both.length > 42000) out.push(`too large (${both.length} chars, max 42000)`);
  for (const [re, why] of FORBIDDEN) if (re.test(both)) out.push(why);
  try { new Function("tl", "$", "at", "D", "W", "H", "K", g.js); } catch (e: any) { out.push(`js does not parse: ${e.message}`); }
  for (const m of g.js.matchAll(/for\s*\([^;]*;[^;]*<\s*=?\s*(\d+)/g)) if (Number(m[1]) > 400) out.push("loops must stay under 400 iterations");
  for (const m of g.js.matchAll(/\bat\(\s*(\d+)\s*\)/g)) if (Number(m[1]) >= nWords) out.push(`at(${m[1]}) is past the last word (the scene has ${nWords} words, indexes 0-${nWords - 1})`);
  if (/\bgsap\.(to|from|fromTo|set|timeline)\b/.test(g.js)) out.push("put every tween on tl (tl.to/tl.fromTo/tl.set) with an explicit position, never gsap.to");
  if (/\bpathLength\b/.test(g.js)) out.push("never tween or assign pathLength (it is read-only on SVGGeometryElement in Chrome and crashes the renderer); draw strokes with stroke-dasharray/stroke-dashoffset or K.draw");
  if (/>\s*\.\.\.\s*</.test(g.html)) out.push("html contains a placeholder ellipsis (...) instead of real elements");
  if (/background\s*:\s*var\(--ground\)/i.test(g.html) && /\bK\.(scene3d|canvas2d)\b/.test(g.js)) out.push("remove opaque background:var(--ground) from html so K.scene3d / K.canvas2d stays visible behind labels");
  if (/\bd3\b\s*[?.]/.test(g.js)) out.push("d3 is not loaded — never reference d3");
  for (const m of g.js.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*info\.rng\s*\(\s*\)/g)) {
    const fnUse = new RegExp(`\\b${m[1].replace(/\$/g, "\\$")}\\s*\\(`);
    if (fnUse.test(g.js)) {
      out.push(`info.rng() returns a float (0..1), not a function — use K.rng(seed) or "var ${m[1]} = info.rng" instead of "var ${m[1]} = info.rng()"`);
    }
  }
  const ALLOWED_KIT = new Set(["C", "label", "grid", "on", "globe", "clock", "tick", "plot", "at", "arrow", "orbit", "along", "draw", "count", "show", "hide", "pulse", "bars", "isoBox", "badge", "panel", "stickman", "stampCard", "token", "pitch", "tacticalArrow", "map", "flag", "chapterCard", "legendHud", "gauge", "termWindow", "rubberStamp", "specSheet", "chip", "gpuCard", "thermometer", "shieldCard", "rng", "ease", "palette", "canvas2d", "scene3d"]);
  for (const m of g.js.matchAll(/\bK\.([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
    if (!ALLOWED_KIT.has(m[1])) out.push(`unknown diagram kit helper K.${m[1]}`);
  }
  // Demo-noun leak & style-drift guards (only when a StyleGrammar is active).
  if (opts.grammar) {
    const gr = opts.grammar;
    const topicLower = (opts.topicText ?? "").toLowerCase();
    for (const noun of gr.bannedDemoNouns) {
      if (topicLower.includes(noun.toLowerCase())) continue;
      const re = new RegExp(`\\b${noun.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(g.html)) out.push(`banned template demo noun "${noun}" leaked into diagram markup — draw this scene's actual subject instead`);
    }
    // Ground-fill polarity drift check on root <svg> or top-level style background
    const bgMatch = g.html.match(/<(?:svg|div)[^>]*style\s*=\s*["'][^"']*background(?:-color)?\s*:\s*(#[0-9a-fA-F]{6})/i);
    if (bgMatch && !isGroundPolarityMatch(bgMatch[1], gr.mode)) {
      out.push(`ground colour ${bgMatch[1]} flips the locked ${gr.mode.toUpperCase()} style polarity — keep var(--ground) (${gr.palette.ground}) or transparent`);
    }
    // Foreign font-family literal check (only allow CSS classes / locked fonts / generic fallbacks)
    const allowedFonts = new Set([
      gr.typography.headingFont.toLowerCase(),
      gr.typography.bodyFont.toLowerCase(),
      gr.typography.monoFont.toLowerCase(),
      "serif", "sans-serif", "monospace", "georgia", "inter", "arial", "var(--font-value)", "var(--font-label)", "var(--font-cap)",
    ]);
    for (const fm of g.html.matchAll(/font-family\s*[:=]\s*["']([^"']+)["']/gi)) {
      const first = fm[1].split(",")[0].replace(/['"]/g, "").trim().toLowerCase();
      if (first && !allowedFonts.has(first) && !first.startsWith("var(")) {
        out.push(`off-style font-family "${first}" — use ONLY class="serif" or class="mono" so every scene stays locked to ${gr.label}`);
      }
    }
  }
  return out;
}

/**
 * Remove `pathLength` tween properties from a graphic's JS (older generated graphics may contain them).
 * Chrome exposes SVGGeometryElement.pathLength as read-only, so GSAP's tween throws at runtime. Scans JS instead of
 * regex-replacing so nested calls and string literals survive intact.
 */
export function sanitizeGraphicJs(js: string): string {
  if (!/\bpathLength\b/.test(js)) return js;
  const isIdent = (c: string | undefined) => !!c && /[A-Za-z0-9_$]/.test(c);
  const skipString = (s: string, i: number): number => {
    const q = s[i++];
    while (i < s.length) {
      if (s[i] === "\\") { i += 2; continue; }
      if (s[i] === q) return i + 1;
      i++;
    }
    return i;
  };
  /** Skip a property value starting at `i`, returning the index of its top-level delimiter (`,` or `}`) or EOF. */
  const valueEnd = (s: string, i: number): number => {
    let depth = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '"' || c === "'" || c === "`") { i = skipString(s, i); continue; }
      if (c === "/" && s[i + 1] === "/") { const n = s.indexOf("\n", i); i = n < 0 ? s.length : n; continue; }
      if (c === "/" && s[i + 1] === "*") { const n = s.indexOf("*/", i + 2); i = n < 0 ? s.length : n + 2; continue; }
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") {
        if (depth === 0) return i;
        depth--;
      } else if (c === "," && depth === 0) return i;
      i++;
    }
    return i;
  };
  let out = "";
  let i = 0;
  while (i < js.length) {
    const c = js[i];
    if (c === '"' || c === "'" || c === "`") { const j = skipString(js, i); out += js.slice(i, j); i = j; continue; }
    if (c === "/" && js[i + 1] === "/") { const n = js.indexOf("\n", i); const j = n < 0 ? js.length : n; out += js.slice(i, j); i = j; continue; }
    if (c === "/" && js[i + 1] === "*") { const n = js.indexOf("*/", i + 2); const j = n < 0 ? js.length : n + 2; out += js.slice(i, j); i = j; continue; }
    if (js.startsWith("pathLength", i) && !isIdent(js[i - 1]) && !isIdent(js[i + 10])) {
      // Only object-property form `pathLength: ...` (a `.pathLength` read or assignment is left alone).
      let k = i + 10;
      while (/\s/.test(js[k] ?? "")) k++;
      if (js[k] === ":" && /[{,]/.test(js.slice(0, i).trimEnd().slice(-1))) {
        let end = valueEnd(js, k + 1);
        // Drop the separator comma: prefer the trailing one, otherwise the leading one (already in `out`).
        let after = end;
        while (/\s/.test(js[after] ?? "")) after++;
        if (js[after] === ",") {
          end = after + 1;
          while (js[end] === " " || js[end] === "\t") end++;
        } else {
          out = out.replace(/,\s*$/, "");
        }
        i = end;
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

const SYSTEM = `You are a motion designer who builds science and tech explainer graphics in code, in the style of the best narrated diagram explainers: thin precise linework on a calm ground, live-drawn diagrams, charts with real axes, equations, labelled objects, and nothing decorative that does not explain.

You write ONE scene of a vertical 1080x1920 video. Return HTML (inline SVG and/or absolutely positioned divs) and a JavaScript fragment that adds tweens to an existing GSAP timeline.

STAGE AND SAFE AREA
- Coordinates are pixels of a 1080x1920 frame. Captions occupy y 290-460 (top); platform UI covers the top 160px, the bottom 400px, the left 120px and the right 160px. Put the diagram inside x 130-920, y 500-1480.
- The ground is already painted (var(--ground); light or dark per this video's ART DIRECTION below). Colour ONLY with the CSS variables: var(--ink) main lines/text, var(--accent) the one thing that matters now, var(--accent2) secondary motion, var(--dim) labels/inactive items, var(--grid) quiet guide lines. They are contrast-checked for this video's ground.
- Fonts: class="mono" (this video's label font) for small UPPERCASE labels (28-32px, letter-spacing .12em, fill var(--dim)) and axis ticks; class="serif" (this video's value font) for headings/values (40-90px). Set fonts ONLY via these two classes. No other fonts. Minimum text size 28px (phone legibility).
- Lines: stroke-width 2-4 for structure, 1-1.5 for grids. Rounded caps. No drop shadows, no gradients except subtle radial glows (opacity <= .25).

WHAT TO DRAW
- Draw the mechanism the narration explains, literally: the object, its parts, the forces/flows/steps, a chart, an equation, a before/after. One clear idea per scene. Label things with short mono captions.
- Prefer: perspective grids, cross-sections, plotted curves with labelled axes, timelines, counters that tick to a value, arrows that draw on, objects that move along paths, highlighted regions.
- Real numbers only if they appear in the narration or the visual brief. If the brief is approximate, label it "not to scale" or "illustrative".
- Never draw logos or brand marks, real people's faces, or text paragraphs. No emoji.

TIMING (critical)
- The narration of this scene is given as numbered words. at(i) returns the absolute time (seconds) when word i starts being spoken. D is the scene duration; at(0) is the scene start.
- Reveal each element exactly when the word that names it is spoken: tl.fromTo("#g-earth",{opacity:0,scale:.9},{opacity:1,scale:1,duration:.5,ease:"power3.out"}, at(7)).
- Everything must be visible by at(0)+0.4 at the latest EXCEPT elements revealed on a cue. Something should be moving gently at every moment (a slow drift, a ticking counter, a path being traced) so the frame is never dead.
- Every tween goes on tl with an explicit absolute position (at(i), or at(0)+x). Never gsap.to, never relative "+=" positions, never repeat:-1 (use a finite repeat that ends before at(0)+D).

MOTION CRAFT
- Eases: entrances power3.out/expo.out (0.35-0.7s); continuous motion sine.inOut or none; never bounce/elastic for diagrams.
- Draw lines on with stroke-dasharray/stroke-dashoffset (set dasharray to the path length you compute or a generous constant like 2000 and animate dashoffset from 2000 to 0). Never tween or assign pathLength: it is read-only on SVGGeometryElement in Chrome and throws a runtime error. Use K.draw or stroke-dashoffset.
- Vary the entrance per element (draw-on, scale from .9, fade+rise 20px, mask wipe). Stagger lists 0.06-0.12s.
- Counters: animate a proxy object and write its value in onUpdate into the element's textContent with toFixed.

DIAGRAM KIT (K) — tested building blocks; prefer them over hand-drawing the same thing. They draw into the scene when your js runs, so hide/reveal them with tweens (fromTo opacity 0→1 at the cue word). Ids you pass start with "g-".
- K.grid({id,cx:540,horizon:700,width:1400,near:1,far:6,lines:16,dip:{x:0,z:3,depth:1.2,r:0.9}}) perspective sheet; dip makes a gravity well. K.on(gridId,u,v) → [x,y] screen point on it (u -1..1 across, v 0..1 near→far).
- K.globe({id,cx,cy,r}) stylised planet (no real map). K.clock({id,cx,cy,r}) analogue clock; K.tick(tl,id,at,dur,turns) runs it (different turns = clocks running at different rates).
- K.plot({id,x,y,w,h,xr:[a,b],yr:[a,b],f:(x)=>y | points:[[x,y]...],xticks:[..],yticks:[..],xlabel,ylabel,color}) chart with axes; the curve is "#<id>-curve"; K.at(plotId,x,y) → screen point.
- K.arrow({id,x1,y1,x2,y2,color}) ("#<id>-line", "#<id>-head"); K.orbit({id,cx,cy,rx,ry,dashed}) ("#<id>-path"); K.along(tl,"#g-sat","#g-orb-path",at,dur) moves along it.
- K.label({id,x,y,text,kind:"mono"|"serif",size,color,anchor,in:"#g-group"}).
- Editorial/tactical primitives (paper-cutout & broadcast styles): K.stampCard({id,x,y,w,h,fill,kicker,title,leftTag,rightTag,clock}), K.token({id,x,y,w,r,num,kind:"stamp"|"badge",color,target,name}), K.pitch({id,yHorizon,scheme:"navy"|"turf",perspective,net,zones}), K.tacticalArrow({id,x1,y1,cx,cy,x2,y2,color,width,dashed}).
- Geography, flags, chapter cards & concept HUD primitives (use for stickman documentaries & deep math lessons!): K.map({id,region:"nigeria"|"africa"|"eurasia"|"europe"|"antarctica-ross"|"world",x,y,w,h,highlight,pins:[{x,y,label,color}],routes:[{points:[[x,y]...],color,dashed}]}) [pins/routes in 0..100 normalized region coords], K.flag({id,country:"nigeria"|"biafra"|"norway"|"uk"|"france"|"usa",x,y,w,h,pole}), K.chapterCard({id,step,title,x,y,w,h}), K.legendHud({id,items:[{text,color,textColor}],x,y,gap}) [color-locked persistent concept pills].
- Retro desktop/hardware UI primitives (CRT/arcade HUD styles): K.termWindow({id,x,y,w,h,title,cornerColor}) [(x,y) top-left], K.specSheet({id,x,y,w,header,rows:[{label,value,highlight}]}) [(x,y) top-left], K.rubberStamp({id,x,y,w,h,text,color,angle}) [centred at (x,y)], K.chip({id,x,y,w,h}), K.gpuCard({id,x,y,w,h,title}), K.gauge({id,cx,cy,r,zones:true,valueText,label}), K.thermometer({id,x,y,h,level,color}), K.shieldCard({id,x,y,w,scale,label,pill,color}) [x is horizontal CENTRE, y is top edge, height ~455*scale; use scale:0.55 inside CRT screen].
- HiDPI Canvas2D & Shared Three.js 3D Studio Stage (USE THESE when the selected style uses Canvas2D, GLSL-like shaders, or Three.js PBR 3D objects/worlds!):
  * K.canvas2d(tl, (ctx, p, t, info) => { ... }, { seed: 42 }): mounts a crisp WxH HiDPI <canvas> animated deterministically from p=0..1 over the scene's full duration. info gives { W, H, D, colors: { ground, ink, accent, accent2, dim, grid }, rng, ease: { clamp, lerp, smoothstep, outCubic, outBack } }. Draw smooth gradients, Bezier ribbons, multi-pass glows, particle fields (info.rng() returns a 0..1 float; for a generator function use var rand = info.rng or var rand = K.rng(17)), stipple/chalk grain, architectural silhouettes, radial telemetry, or isometric prisms, keeping typography crisp in SVG overlay!
  * K.scene3d(tl, (THREE, scene, cam, info) => { ...; return { hero, orbit }; }, (THREE, scene, cam, p, t, state, info) => { ... }, { fov: 32, hemi: 0.9, keyIntensity: 2.3 }): renders real PBR Three.js 3D geometry (beveled billets, cutaway rotors/cylinders, glowing cores, terrain slabs, planetary spheres, orbital rings, studio ground shadows, rim lighting) on a single shared WebGL canvas behind SVG/Canvas2D callout labels. Set cam.position & cam.lookAt in both setup and render (smooth orbital drift!), use THREE.MeshStandardMaterial / THREE.MeshPhysicalMaterial, and ALWAYS include a subtle <svg id="g-stage"> foreground layer with K.label / K.badge / callouts pointing cleanly to key parts!
- Deterministic PRNG: NEVER call Math.random(); use K.rng(seed) (returns deterministic 0..1 generator).
- Animation helpers: K.draw(tl,sel,at,dur) draws strokes on; K.count(tl,sel,from,to,at,dur,{digits,suffix,prefix}) counts text; K.show(tl,sel,at,{y,scale,stagger}); K.hide(tl,sel,at); K.pulse(tl,sel,at).
- Mix freely with your own SVG in the html. Your html may be just <svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg> (keep SVG root background transparent so K.canvas2d and K.scene3d show behind labels!).

CODE CONTRACT
- All ids MUST start with "g-". The js receives: tl (GSAP timeline), K (the kit), $(sel) (querySelectorAll scoped to this scene), at(i), D, W=1080, H=1920. Select with strings like "#g-orbit" (they are scoped automatically) or with $(".g-tick").
- Allowed in js: K.*, THREE (via K.scene3d callbacks), tl.to/tl.fromTo/tl.set, $(...), arithmetic, Math (not Math.random), bounded for loops (strictly <= 350 iterations — for grain/particles/stipple use 150-300 items, NEVER 400+), do not create DOM yourself (use html, K.canvas2d, K.scene3d, or K.*).
- Not allowed: <script>, <style>, external URLs or images, fetch, timers, Date, Math.random, window/document globals, while loops.

Return ONLY JSON: {"html":"...","js":"...","notes":"one line: what the viewer sees"}`;

/** Extract technical render-engine hint ONLY (never pastes raw demo nouns from STYLE.md). */
function extractTemplateBlueprint(ex: string): string {
  let demoPath = "";
  try {
    const ref = repoStyle(explainerRoot(), ex);
    if (ref) demoPath = ref.demoPath;
  } catch { /* engine unavailable */ }
  if (!demoPath || !existsSync(demoPath)) return "";
  const html = readFileSync(demoPath, "utf8");
  const usesThree = /\bTHREE\b/.test(html);
  const worldMatch = html.match(/createPhysicalWorld\(\s*["']([^"']+)["']/);
  return usesThree
    ? `TEMPLATE RENDER ENGINE: Three.js 3D PBR stage${worldMatch ? ` (preset: "${worldMatch[1]}")` : ""} — use K.scene3d + layered crisp SVG labels/callouts! Build THIS scene's actual subject in 3D (never reference demo props).`
    : `TEMPLATE RENDER ENGINE: HiDPI Canvas2D / Vector stage — use K.canvas2d + crisp SVG overlays (K.label, K.badge, K.panel, K.plot, K.arrow)! Draw THIS scene's actual subject cleanly.`;
}

function systemFor(pr: Project, dir: Direction, grammar: StyleGrammar): string {
  const W = pr.config.video.width, H = pr.config.video.height;
  const landscape = W > H;
  const bottomCaps = dir.captionStyle === "paper-card" || dir.captionStyle === "arcade-outline";
  const stageLine = landscape
    ? bottomCaps
      ? `- Coordinates are pixels of a ${W}x${H} LANDSCAPE frame. Captions sit in the lower strip (y ${H - 170}-${H - 40}); compose the hero scene inside x 110-${W - 110}, y 90-${H - 200}. Keep root <svg> transparent so K.scene3d / K.canvas2d stays visible behind labels.`
      : `- Coordinates are pixels of a ${W}x${H} LANDSCAPE frame. Captions occupy y 60-185 (top); compose the hero scene inside x 110-${W - 110}, y 215-${H - 95}. Keep root <svg> transparent so K.scene3d / K.canvas2d stays visible behind labels.`
    : dir.motif === "retro-desk" && dir.mode === "dark"
      ? `- Coordinates are pixels of a 1080x1920 frame. A persistent desktop CRT workstation backdrop is already painted behind the scene; put ALL diagrams strictly inside the display stage x 165-915, y 365-1045, keeping bottom arcade captions clear (y 1240-1560). Keep the root <svg> transparent (no opaque background fill).`
      : bottomCaps
        ? `- Coordinates are pixels of a 1080x1920 frame. Captions sit in the lower third (y 1320-1620); platform UI covers the bottom 400px, left 100px and right 120px. Compose visuals in x 110-965, y 220-1280. Keep root <svg> transparent so K.scene3d / K.canvas2d and backdrop layers remain visible behind labels.`
        : `- Coordinates are pixels of a 1080x1920 frame. Captions occupy y 290-460 (top); platform UI covers the top 160px, the bottom 400px, the left 120px and the right 160px. Put the focal 3D/Canvas/SVG diagram inside x 130-920, y 500-1480. Keep root <svg> transparent so K.scene3d / K.canvas2d and backdrop layers remain visible behind labels.`;
  const base = SYSTEM
    .replaceAll("1080x1920", `${W}x${H}`)
    .replaceAll("W=1080, H=1920", `W=${W}, H=${H}`)
    .replace(
      `- Coordinates are pixels of a ${W}x${H} frame. Captions occupy y 290-460 (top); platform UI covers the top 160px, the bottom 400px, the left 120px and the right 160px. Put the diagram inside x 130-920, y 500-1480.`,
      `${stageLine}\n- DRAW WHAT THIS SCENE'S FACTS/STORY PRESENT: depict the literal setting, era details, named characters/objects, or worked equations/mechanisms from VISUAL BRIEF, SETTING, SUBJECTS, ACTION, and DETAILS — styled strictly in the locked StyleGrammar below. Never recycle reference demo props!\n- SVG ORIGIN RULE: never use pixel units inside transformOrigin (e.g. "540px 890px" breaks SVG groups). Use svgOrigin: "cx cy" (or transformOrigin: "50% 50%" on shapes with transform-box:fill-box).`,
    );
  const stackHint = pr.style?.explainerExample ? extractTemplateBlueprint(pr.style.explainerExample) : "";
  return `${base}\n\n${styleLockSheet(grammar)}${stackHint ? `\n\n${stackHint}` : ""}`;
}

/** Build (or rebuild) the graphic for one scene. Retries with lint + style-drift problems fed back. */
/** Exactly what the drawing AI is sent for one scene (also shown to the user as the full drawing brief). */
export function graphicPrompt(pr: Project, script: Script, sceneId: string, o: { previous?: Graphic | null; feedback?: string[] } = {}) {
  const i = script.scenes.findIndex(s => s.id === sceneId);
  const sc = script.scenes[i];
  const prevSc = i > 0 ? script.scenes[i - 1] : null;
  const words = sc.narration.trim().split(/\s+/).filter(Boolean);
  const neighbour = (k: number) => script.scenes[k] ? `${script.scenes[k].narration}` : "(none)";
  const brief = readJson<{ topic: string; notes?: string }>(pr.p("brief.json"));
  const topicText = `${brief.topic} ${brief.notes ?? ""} ${sc.narration}`;
  const grammar = extractStyleGrammar(pr.style, topicText);
  const dir = loadDirection(pr) ?? styleDirection(pr);
  const sys = systemFor(pr, dir, grammar);
  const v = sc.visual;
  const lockPhrases = (v.uses ?? []).map(id => script.locks?.find(l => l.id === id)?.phrase).filter(Boolean) as string[];
  const asList = (x: unknown): string[] => Array.isArray(x) ? x.map(String).filter(Boolean) : typeof x === "string" && x.trim() ? [x.trim()] : [];
  const subjects = asList(v.subjects);
  const details = asList(v.groundingDetails);
  const frameBlock = [
    `VISUAL BRIEF: ${v.prompt}`,
    ...(v.setting ? [`SETTING: ${v.setting}`] : []),
    ...(subjects.length ? [`SUBJECTS TO DRAW: ${subjects.join(", ")}`] : []),
    ...(v.action ? [`ACTION: ${v.action}${v.before && v.after ? ` (${v.before} -> ${v.after})` : ""}`] : []),
    ...(details.length ? [`GROUNDED DETAILS: ${details.join(", ")}`] : []),
    ...(lockPhrases.length ? [`LOCKED APPEARANCES (keep identical): ${lockPhrases.join(" | ")}`] : []),
    ...(sc.onScreen ? [`KEY ON-SCREEN TEXT (show it as the heading or value): ${sc.onScreen}`] : []),
  ].join("\n");
  const prevHandoff = prevSc
    ? `FLOW HANDOFF FROM PREVIOUS SCENE (${prevSc.id}): motion was "${prevSc.visual.motion ?? "steady"}", ended on "${prevSc.visual.after ?? prevSc.visual.prompt.slice(0, 90)}"${v.transitionFromPrev ? `. Transition cue: ${v.transitionFromPrev}` : ""}. Keep identical palette, ground, font pairing, stroke weights, and lighting!`
    : "OPENING SCENE: establish the locked visual world immediately at t=0 (frame 0 must be crisp and on-topic).";
  const user = `VIDEO TOPIC: ${brief.topic}
WHOLE SCRIPT (context; draw only this scene):
${script.scenes.map(s => `[${s.id}] ${s.narration}`).join("\n")}

THIS SCENE: ${sc.id} (scene ${i + 1} of ${script.scenes.length})
Previous scene said: ${neighbour(i - 1)}
Next scene says: ${neighbour(i + 1)}
${prevHandoff}
${directionBrief(loadDirection(pr))}
${frameBlock}${presenterBrief(pr, script, sceneId) ? `\n${presenterBrief(pr, script, sceneId)}` : ""}
NARRATION WORDS (index:word):
${words.map((w, k) => `${k}:${w}`).join(" ")}

${o.previous && o.feedback?.length ? `\nYOUR PREVIOUS VERSION OF THIS SCENE (rendered and reviewed):\nHTML:\n${o.previous.html}\nJS:\n${o.previous.js}\n\nREVIEW OF THE RENDERED FRAMES — fix every point, keep what works:\n${o.feedback.map(f => `- ${f}`).join("\n")}\n` : ""}
Return ONLY the JSON.`;
  return { system: sys, user, words: words.length, grammar, topicText };
}

export async function generateGraphic(pr: Project, script: Script, sceneId: string, o: { previous?: Graphic | null; feedback?: string[] } = {}): Promise<Graphic> {
  const { system: sys, user, words, grammar, topicText } = graphicPrompt(pr, script, sceneId, o);
  let feedback = "";
  let last: string[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await completeJson(pr.config.providers.llm, { system: sys, user: user + feedback, mock: () => synthesizeSceneGraphic(pr, script, sceneId) }, raw => {
      const html = String((raw as any)?.html ?? ""), js = String((raw as any)?.js ?? "");
      return { html, js, notes: String((raw as any)?.notes ?? "").slice(0, 300) };
    });
    last = lintGraphic(r.value, words, { grammar, topicText });
    if (/\btransformOrigin\s*:\s*['"][^'"]*px['"]/i.test(r.value.js) && /#g-/.test(r.value.js)) {
      last.push(`use svgOrigin: "cx cy" instead of pixel transformOrigin on SVG #g- elements`);
    }
    if (!last.length) {
      const g: Graphic = { ...r.value, at: new Date().toISOString(), provider: r.provider };
      writeJson(graphicPath(pr, sceneId), g);
      return g;
    }
    const loopHint = last.some(p => /under 400 iterations/i.test(p))
      ? "\nHINT: Reduce every `for` loop bound to <= 320 iterations (e.g. 160-280 particles, grain specks, or ticks instead of 400+)."
      : "";
    feedback = `\n\nYOUR PREVIOUS ANSWER WAS REJECTED. Fix these problems and return the whole JSON again:\n${last.map(p => `- ${p}`).join("\n")}${loopHint}`;
  }
  throw new Error(`graphic for ${sceneId} failed the code checks: ${last.join("; ")}`);
}


/** Scope a graphic's ids/selectors to its scene so scenes can't collide. Used by compose. */
export function scopeGraphic(g: { html: string; js: string }, sid: string) {
  // Both quote styles: models write id='g-x' as often as id="g-x". Unscoped ids silently break every tween on them.
  const html = g.html
    .replace(/\bid\s*=\s*(["'])g-/g, `id=$1${sid}-g-`)
    .replace(/url\(\s*(["']?)#g-/g, `url($1#${sid}-g-`)
    .replace(/\bhref\s*=\s*(["'])#g-/g, `href=$1#${sid}-g-`);
  const js = sanitizeGraphicJs(g.js).replace(/(["'`])#g-/g, `$1#${sid}-g-`).replace(/(["'`])\.g-/g, `$1#gfx-${sid} .g-`);
  return { html, js };
}
