/** Build the explainer-video skill prompt sent to the local OpenAI-compatible endpoint. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { explainerRoot, readRepoStyleDemo, readRepoStyleDoc, repoStyle } from "./repo.ts";
import { styleGrammarBrief, type StyleGrammar } from "../styles/grammar.ts";

function compactSkill(root: string): string {
  const p = join(root, "skills", "explainer-video", "SKILL.md");
  if (!existsSync(p)) return "";
  let s = readFileSync(p, "utf8");
  // Keep the operational skill instructions; strip marketing/fallback boilerplate that is not useful for code generation.
  s = s.replace(/^---[\s\S]*?---\s*/m, "");
  s = s.replace(/## When a Style Is Unindexed[\s\S]*$/m, "");
  s = s.replace(/## 5-Step Custom Production Workflow/, "## 5-Step Production Workflow");
  return s.trim().slice(0, 9000);
}

function reference(root: string, rel: string, maxChars: number): string {
  const p = join(root, "skills", "explainer-video", "references", rel);
  if (!existsSync(p)) return "";
  return readFileSync(p, "utf8").trim().slice(0, maxChars);
}

/** Detect technical runtime stack ONLY (Three.js vs Canvas2D vs DOM) — never leaks demo story objects/props. */
function technicalStackHint(slug: string, root: string): string {
  const demo = readRepoStyleDemo(slug, root) ?? "";
  const doc = readRepoStyleDoc(slug, root) ?? "";
  const usesPhysicalWorld = /createPhysicalWorld/.test(demo);
  const usesThreeHelpers = /createThreeStage/.test(demo);
  const usesThree = /\bTHREE\b|from\s+["']three["']/.test(demo) || /\bThree\.js\b/i.test(doc);
  const usesDomLayer = /st\.domLayer/.test(demo);
  const usesCinema = /\/core\/runtime\/cinema\.js/.test(demo);
  const lines = [
    usesThree
      ? usesPhysicalWorld
        ? "Runtime stack: Three.js via `createPhysicalWorld(...)` (call `world.renderToStage(stage)` each frame; draw 2D text/labels AFTER)."
        : usesThreeHelpers
          ? "Runtime stack: Three.js via `createThreeStage(st, {...})` (call `three.render()` each frame)."
          : "Runtime stack: Three.js (`<script type=\"importmap\">` mapping \"three\" to `/node_modules/three/build/three.module.js`) — attach renderer.domElement to `st.glContainer` and call `renderer.render(scene, camera)` every frame."
      : "Runtime stack: HiDPI Canvas2D on `st.ctx` (paint full background first inside `st.start`).",
    ...(usesDomLayer ? ["Optional overlay: may use `st.domLayer` HTML cards with leaf `data-rc=\"label\"` markers."] : []),
    ...(usesCinema ? ["Optional helper: `/core/runtime/cinema.js` is available for cinematic caption/vignette framing."] : []),
  ];
  return lines.join("\n");
}

export interface ExplainerPromptInput {
  /** Upstream explainer-video style slug. */
  styleSlug: string;
  /** Studio label (distinct from upstream title). */
  styleLabel?: string;
  /** Extracted StyleGrammar locking palette/fonts/finish/transitions while banning upstream demo nouns. */
  styleGrammar?: StyleGrammar;
  topic: string;
  title: string;
  duration: number;
  fps?: number;
  aspect?: "16:9" | "9:16" | "both";
  /** Short mode authors narration/captions itself; film mode uses injected __EXPLAINER_DATA__. */
  mode: "short" | "film";
  narration?: string;
  captions?: { start: number; end: number; text: string }[];
  shots?: {
    id: string; start: number; end: number; title: string; narration: string; visualPrompt: string; onScreen?: string;
    setting?: string; subjects?: string[]; action?: string; before?: string; after?: string; groundingDetails?: string[];
    transitionFromPrev?: string; locks?: string[];
  }[];
  feedback?: string;
  previousHtml?: string;
  root?: string;
}

export function buildExplainerPrompt(i: ExplainerPromptInput): { system: string; user: string } {
  const root = i.root ?? explainerRoot();
  const ref = repoStyle(root, i.styleSlug);
  const styleMeta = ref?.meta ?? {};
  const palette = Array.isArray(styleMeta.palette) ? styleMeta.palette.join(", ") : "";
  const skill = compactSkill(root);
  const director = reference(root, "director-playbook.md", 3600);
  const hooks = reference(root, "retention-hooks.md", 1600);
  const qa = reference(root, "dual-aspect-qa.md", 1500);
  const stackHint = technicalStackHint(i.styleSlug, root);
  const grammarBlock = i.styleGrammar
    ? styleGrammarBrief(i.styleGrammar)
    : `STYLE PALETTE & MEDIUM: ${i.styleLabel ?? styleMeta.titleEn ?? i.styleSlug}. Palette: ${palette}. Tagline: ${styleMeta.taglineEn ?? ""}. Keep exact palette, typography, lighting, and motion language consistent across 100% of the video — NEVER copy story objects, props, or placeholder numbers from any reference demo.`;

  const system = `You are an expert motion-graphics engineer using the doorlessai/explainer-video skill.
You write ONE complete deterministic HTML scene powered by the explainer-video runtime. Return only the final HTML document inside a \`\`\`html code fence — no explanation.

=== EXPLAINER-VIDEO SKILL ===
${skill}

=== DIRECTOR PLAYBOOK (key rules) ===
${director}

=== RETENTION HOOKS ===
${hooks}

=== DUAL-ASPECT QA RULES ===
${qa}

=== CHOSEN STYLE GRAMMAR: ${i.styleLabel ?? styleMeta.titleEn ?? i.styleSlug} ===
${grammarBlock}
BGM bed: ${styleMeta.bgm ?? "editorial_pulse"}
${stackHint}

=== TWO NON-NEGOTIABLE RULES (STYLE LOCK + SHOT FIDELITY) ===
1. UNBROKEN STYLE & FLOW: From t=0 to t=duration, EVERY shot uses the exact same ground polarity, palette hexes, typography, linework/stroke feel, lighting mood, texture/grain, and easing defined above. Share ONE global stylesheet/token set and shared helpers (\`drawGround\`, \`drawCard\`, \`drawLabel\`, \`ease\`). Chain shots with smooth transitions matching the style's motion language — never switch styles mid-video.
2. DRAW WHAT EACH SHOT'S FACTS/STORY PRESENT (NEVER DEMO PROPS): Inside that locked style, each shot MUST render its own literal subject — the real historical setting/era/artifact/map, the named fictional characters and physical action, or the actual physical mechanism/worked equation named in the shot's \`DRAW\`, \`SETTING\`, \`SUBJECTS\`, \`ACTION\`, and \`DETAILS\`.
   - Use a \`switch (shotIdx)\` (or dedicated per-shot render functions like \`drawShot0(t, p)\`, \`drawShot1(t, p)\`, or named functions per example/location/era) so distinct beats visually transform instead of showing the same generic loop with swapped labels!
   - NEVER paste random decimal arrays, placeholder neural cubes, unrelated temples/hulls, or any item in the banned demo-noun list above.
   - If a style uses Three.js, build the ACTUAL topic/story objects in Three.js (or cleanly lit architectural/diagram assemblies for this topic) — never a frozen 2D box mimic.
Fill the canvas: hero composition spans 55–85% of the Subject band (W/H-relative coordinates); headline 56–96px (portrait 52–84px), chips/labels 22–34px. Keep continuous motion and a clear \`BEFORE -> AFTER\` state change inside every shot.

=== EXPLAINERSTAGE API CHEAT SHEET (USE THESE EXACT SIGNATURES) ===
- constructor: \`new ExplainerStage({ id, title, duration, fps, bg, captions, chapters?, events })\`. It creates the page DOM and its own #explainer-canvas automatically. Do NOT put a <canvas> tag in your HTML and do NOT call getElementById("canvas"). The stage exposes:
  - \`st.W\`, \`st.H\` (logical pixels 1920x1080 or 1080x1920 — READ ONLY, never assign to them)
  - \`st.isPortrait\`, \`st.safe = { left, top, right, bottom, w, h, x, y }\`
  - \`st.ctx\` (the 2D canvas context used by the stage; draw on this, do NOT create another 2D canvas)
  - \`st.domLayer\` (optional positioned HTML layer at 1:1 logical pixels, only if the style explicitly needs DOM glass/terminal panels)
  - \`st.glContainer\` (optional WebGL layer; use three-helpers.js if the style is truly 3D). CRITICAL: a 3D world only appears if you actually render it every frame:
    - PREFERRED for physical-world.js: \`import { THREE, createPhysicalWorld, PhysicalMaterials } from "/core/runtime/physical-world.js"; const world = createPhysicalWorld("noir-maquette", { ... });\` then inside \`st.start((t, stage) => { world.renderToStage(stage); /* draw 2D/text overlays AFTER; never clear/fill over it */ })\`. \`world.renderToStage(st, bgOverride)\` paints the sky gradient AND renders the Three.js scene into the stage canvas (it handles resizing/aspect automatically). Do NOT add a separate canvas, do NOT call \`ctx.fillRect\` after it with an opaque color, and do NOT forget this call.
    - PREFERRED for three-helpers.js: \`import { createThreeStage } from "/core/runtime/three-helpers.js"; const three = createThreeStage(st, { ... });\` (it appends the WebGL canvas to \`st.glContainer\`) then call \`three.render()\` inside \`st.start\`.
    - If you build a raw \`new THREE.WebGLRenderer(...)\` yourself, you MUST append \`renderer.domElement\` to \`st.glContainer\` (position:absolute; inset:0; width:100%; height:100%) AND call \`renderer.render(scene, camera)\` inside \`st.start\` every frame. A renderer that is never attached/rendered is invisible and fails validation as blank/static.
- \`st.start((t, stage) => { /* draw frame for time t */ });\` — the callback receives (t, stage); every frame must be a pure function of t. Never call st.start more than once and never re-write st.W/st.H.
- Text helpers (ALL take positional arguments, NOT an options object as the first argument):
  - \`st.drawText("Message", x, y, { size: 64, weight: 800, color: "#fff", align: "left" | "center" | "right", baseline: "top" | "middle" | "alphabetic" | "bottom", maxWidth: number, alpha: 0..1, family: "Inter, sans-serif", letterSpacing: 0, role: "title" | "body" | "label" | "caption", decorative?: boolean })\`
  - \`st.drawParagraph("Longer wrapped copy", x, y, maxWidth, lineHeight, opts)\`
  - \`st.drawChip("LABEL", x, y, { size, bg, border, color, alpha, align: "left" | "center" | "right", role: "chip" })\` — x,y is the top-left (or aligned) corner of the pill.
  - \`st.drawCaptions(t, CAPTIONS, { bg, color, accent, size, y })\` — draws the active cue inside the bottom safe strip.
  - \`drawStyledCaptions(st, t, CAPTIONS, "cinema_yellow", opts)\` from \`/core/runtime/cinema.js\` if the style calls for it.
- Camera helper: \`st.useCamera({ zoom, x, y, rotate, shake, t }, (ctx) => { ... });\` wraps 2D drawing (text drawn inside still registers correctly).
- Motion helpers from \`/core/runtime/motion.js\`: clamp, lerp, TAU, Easing, spring, smoothstep, createRng, noise2D, withAlpha.
- COLOR ARGUMENTS MUST BE STRINGS: every color passed to \`withAlpha(color, alpha)\` / \`lerpColor(a, b, t)\` / \`bg\` / \`ctx.fillStyle\` / \`st.drawText(..., { color })\` must be a CSS hex string such as \`"#ff8800"\` (or \`"rgb(...)"\` for withAlpha). Define palette constants as hex strings; never pass a number, array, or object to a color helper (that throws \`hex.startsWith is not a function\`).
- BACKGROUND IS YOUR JOB (Canvas2D / physical-world scenes): ExplainerStage does NOT auto-fill the 2D canvas and constructor \`bg\` is metadata only. For pure Canvas2D scenes (or \`world.renderToStage\`), paint the full background FIRST inside every \`st.start\` frame: \`ctx.fillStyle = "#15171F"; ctx.fillRect(0, 0, W, H)\` or a \`ctx.createLinearGradient(...)\`/\`createRadialGradient(...)\` (with \`addColorStop\`) assigned to \`ctx.fillStyle\`, then \`fillRect(0,0,W,H)\`. NEVER set \`ctx.fillStyle\` or constructor \`bg\` to a CSS gradient string like \`"linear-gradient(...)"\` — Canvas2D ignores it and the scene shows on the default black page.
- RAW WEBGL LAYERING (CRITICAL): \`st.glContainer\` sits BEHIND the 2D \`st.ctx\` canvas. If you append a raw \`THREE.WebGLRenderer\` canvas to \`st.glContainer\`, do NOT paint an opaque \`ctx.fillRect(0,0,W,H)\` — it will hide your 3D world (and validation sees a frozen blank scene). Instead either (a) create the renderer with \`alpha: false\`, set \`scene.background = new THREE.Color(bg)\`, and draw ONLY translucent overlays + text on \`ctx\`, OR (b) each frame call \`renderer.render(scene, camera)\` then \`ctx.drawImage(renderer.domElement, 0, 0, W, H)\` so the 3D render also becomes the canvas background. With \`createPhysicalWorld\`, simply call \`world.renderToStage(stage)\` first — it paints sky + 3D onto \`ctx\`; draw text/overlays after and never fill over it.
- TEXT CONTRAST: pick text colors that strongly contrast the actual pixels behind them. Use the palette's light cream/white text on dark palettes and near-black ink on light palettes, or put a contrasting pill/plate behind the text. Never draw dark navy/near-black text on a dark background; verify the headline is clearly readable in the rendered frame.
- ALIASES: inside \`st.start((t, stage) => { ... })\`, either use \`st.ctx\` directly or declare \`const ctx = st.ctx;\` before drawing (a bare \`ctx\` without that declaration throws \`ctx is not defined\`).
- DECLARE EVERY IDENTIFIER: never reference an undeclared constant or variable (e.g. \`HEAVY\`, \`ACCENT\`, \`TAU\`). Define palette/weight/font constants at module top, or use literals; when unsure, use plain literals like \`weight: 800\` and \`"#ffffff"\`.
- NO DUPLICATE IDENTIFIERS: imported motion helpers (clamp, lerp, TAU, Easing, spring, smoothstep, createRng, noise2D, withAlpha) already exist — do not redeclare them with \`const\`/\`let\`/\`function\` (that throws \`Identifier 'clamp' has already been declared\`); reuse the imported helper or rename yours (e.g. \`clamp01\`).
- THREE COLOR SAFETY: never call \`.setHSL\`/\`.setRGB\`/\`.setHex\` on a value that might be undefined. In particular \`scene.background\` is undefined until assigned — never write \`scene.background.setHSL(...)\`; instead write \`const c = new THREE.Color(); c.setHSL(h, s, l); scene.background = c;\` (or \`scene.background = new THREE.Color(hex)\`). Guard optional objects like \`scene.fog\`, \`world.floor\` or palette array lookups before mutating them.
- THREE CONSTANTS ARE ON \`THREE\`: never use bare Three.js constants such as \`RGBAFormat\`, \`LinearFilter\`, \`ClampToEdgeWrapping\`, \`DoubleSide\`, \`SRGBColorSpace\`, \`ACESFilmicToneMapping\`, \`PCFSoftShadowMap\` — always prefix them with \`THREE.\` (e.g. \`THREE.RGBAFormat\`, \`THREE.LinearFilter\`) or destructure them from the \`THREE\` namespace; otherwise the page throws \`<NAME> is not defined\`.
- SAFE TEXT POSITIONS (BOTH ASPECTS): every \`st.drawText\` / \`st.drawChip\` coordinate MUST stay inside \`stage.safe\` for BOTH 16:9 (1920x1080) and 9:16 (1080x1920). \`safe.left/top/right/bottom\` are pixel EDGES inside the frame (safe.bottom is near the bottom, NOT a margin), and \`safe.w/h\` are the safe width/height. Derive positions from \`safe.left/top/w/h\` (for example \`safe.left + safe.w * 0.5\`, \`safe.top + safe.h * 0.12\`), not from fixed absolute pixels that can land below 1080px in landscape. NEVER compute \`H - safe.bottom\` (that is the top margin, which moves captions onto the headline). Keep the headline in the upper safe zone and leave the caption band clear. Call \`st.drawCaptions(t, CAPTIONS)\` with default options or \`{ y: safe.bottom - 55 }\`; its \`y\` is the vertical CENTER of the caption pill. Check that every y is between \`safe.top\` and \`safe.bottom - fontSize\` in both aspects (or branch on \`stage.isPortrait\`).
- LAYOUT BANDS (4 NON-OVERLAPPING BANDS — PREVENT COLLISIONS FOREVER):
  1) HEADLINE band: \`safe.top .. safe.top + 110\` (top baseline, concise active shot title/equation/date card — ONLY headline here).
  2) CHAPTER / STEP / DATE CHIP band: \`safe.top + 115 .. safe.top + 165\` — place any section/phase/example chip directly UNDER the headline, NEVER near the bottom captions!
  3) SUBJECT SCENE band: \`safe.top + 185 .. safe.bottom - 140\` — ALL drawings, characters, historical maps/artifacts, equations, rods, strings, and callout labels live strictly here. Keep side callout labels >= 60px clear of clamped ends, pins, or hardware edges so labels never graze objects.
  4) CAPTION band: \`safe.bottom - 115 .. safe.bottom\` — RESERVED for \`st.drawCaptions(t, CAPTIONS)\` defaults or \`y: safe.bottom - 55\`. Chips, badges, and footer pills are FORBIDDEN inside the caption band!
  If a decorative label drifts outside the Subject band, skip drawing it rather than colliding with Headline/Chip/Caption.
- CANVAS 2D API: use only real CanvasRenderingContext2D members. Dashes are \`ctx.setLineDash([...])\` and the property \`ctx.lineDashOffset = n\` (there is NO \`setLineDashOffset\` method). Gradients via \`ctx.createLinearGradient\`/\`createRadialGradient\`. If an API call is uncertain, use simpler standard primitives so the scene cannot throw.

=== OUTPUT CONTRACT (MUST OBEY EXACTLY) ===
1. Return one complete \`<!DOCTYPE html>\` document inside a single \`\`\`html ... \`\`\` fence. Start with \`<!DOCTYPE html>\`, include \`<head>\` and \`<body>\`.
2. In \`<script type="module">\`:
   - \`import { ExplainerStage } from "/core/runtime/stage.js";\`
   - Optionally \`import { clamp, lerp, TAU, Easing, spring, smoothstep, createRng, noise2D, withAlpha } from "/core/runtime/motion.js";\`
   - Other local modules only if needed: \`/core/runtime/cinema.js\`, \`/core/runtime/physics.js\`, \`/core/runtime/three-helpers.js\`. Never import from \`/styles/...\` or any external URL/CDN. No external images, fonts, or network calls.
   - If you use Three.js directly (\`import * as THREE from "three"\`), you MUST also include in \`<head>\`: \`<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>\`. Without that import map a bare \`"three"\` import fails validation.
   - Create \`const st = new ExplainerStage({ id, title, duration: ${Number(i.duration)}, fps: ${i.fps ?? 24}, bg, captions: CAPTIONS, events: EVENTS });\` (do NOT hardcode \`capture: true\`; the URL controls capture/aspect).
   - Drive everything with \`st.start((t, stage) => { ... });\`. Draw the current frame as a pure function of \`t\`.
3. DETERMINISM & SAFETY:
   - NEVER use \`Math.random()\`, \`Date.now()\`, \`performance.now()\`, \`setTimeout\`, \`setInterval\`, \`fetch()\`, \`eval()\`, \`new Function\`, or top-level \`await\`.
   - Guard every array/object lookup; the render callback must never throw for any \`t\` in \`[0, duration]\`.
   - Use only \`t\`, \`stage.W\`, \`stage.H\`, \`stage.isPortrait\`, \`stage.safe\`, and deterministic maths. Use \`createRng(seed)\` if you need pseudo-random placement: it returns a PLAIN FUNCTION, so call it directly (\`const v = rng();\` yields a number in [0,1)) — it has no \`.go()\`, \`.next()\` or any other methods.
   - Do NOT add a <canvas> element to your HTML, do NOT call document.getElementById/querySelector on a canvas, and do NOT create a second 2D drawing context; use \`st.ctx\`. Do NOT assign to \`st.W\` or \`st.H\`.
4. DUAL ASPECT:
   - Author layouts using \`st.isPortrait\` for both 16:9 (1920x1080) and 9:16 (1080x1920).
   - Keep ALL primary text inside \`st.safe\` with at least 24px extra margin; keep captions clear of headlines.
   - Keep text concise (1 big headline/number + optional short label; captions <= 8 words each) so boxes never collide. Never repeat the same text in two places.
5. READCHECK-SAFE TEXT:
   - Draw every visible headline, number, label, chip and caption ONLY via \`st.drawText(...)\`, \`st.drawParagraph(...)\`, \`st.drawChip(...)\`, \`st.drawCaptions(...)\`, \`st.drawChapterRail(...)\`, or helpers from \`/core/runtime/cinema.js\` that call \`st.drawText\` internally (e.g. \`drawStyledCaptions\`).
   - Do NOT use raw \`ctx.fillText\` ANYWHERE in the file (not for headlines, numbers, particles, axes, or debug labels); readcheck registers text only from the stage helpers / registered DOM \`[data-rc]\` nodes. Route ALL visible words through \`st.drawText\` / \`st.drawChip\` / \`st.drawParagraph\` / \`st.drawCaptions\`.
   - Respect the chosen STYLE.md caption guidance. If it forbids \`st.drawCaptions\`, render the caption text with \`st.drawText\` or \`drawStyledCaptions\` inside \`st.safe\` instead.
   - If (and only if) the style uses HTML panels inside \`st.domLayer\`, mark each leaf text element with \`data-rc="label"\` (never on a parent and child at once), keep leaf boxes inside safe bounds and above the caption strip.
   - Never place two registered text boxes in the same area. Keep any caption text in the bottom safe strip clear of headline/labels.
6. VISUAL QUALITY:
   - Follow the chosen style's palette, composition, motion language and typography from STYLE.md, but adapt the subject matter to the user's topic; never copy the demo's story or title text.
   - Frame 0 must already show a striking on-topic composition (not black/blank). Keep continuous motion and at least two clear visual beats across the full duration.
   - Use a rich, layered scene: procedural background, geometric/illustrative shapes, animated camera/parallax, highlights and callouts. Avoid generic dashboards and plain text-only slides.
   - Keep the file compact (roughly 150-320 lines), self-contained, and fast to load in headless Chrome.
7. If feedback is supplied, fix every reported problem in the complete corrected HTML.`;

  const captionsLine = i.captions?.length
    ? `\nCAPTIONS (use these exact cues): ${JSON.stringify(i.captions)}\n`
    : "";
  const shotsLine = i.shots?.length
    ? `\nBEATS / SHOTS (render EACH shot's own grounded subject/setting/action inside the ONE locked style):\n` +
      i.shots.map((s, k) => [
        `${k + 1}. [${s.start.toFixed(2)}s-${s.end.toFixed(2)}s] ${s.title}`,
        `   SAY: ${s.narration}`,
        `   DRAW: ${s.visualPrompt}`,
        ...(s.setting ? [`   SETTING: ${s.setting}`] : []),
        ...(Array.isArray(s.subjects) && s.subjects.length ? [`   SUBJECTS: ${s.subjects.join(", ")}`] : typeof s.subjects === "string" && (s.subjects as string).trim() ? [`   SUBJECTS: ${s.subjects}`] : []),
        ...(s.action ? [`   ACTION: ${s.action}${s.before && s.after ? ` (${s.before} -> ${s.after})` : ""}`] : []),
        ...(Array.isArray(s.groundingDetails) && s.groundingDetails.length ? [`   DETAILS: ${s.groundingDetails.join(", ")}`] : typeof s.groundingDetails === "string" && (s.groundingDetails as string).trim() ? [`   DETAILS: ${s.groundingDetails}`] : []),
        ...(s.locks?.length ? [`   LOCKS (keep identical whenever shown): ${s.locks.join(" | ")}`] : []),
        ...(s.onScreen ? [`   ON-SCREEN: ${s.onScreen}`] : []),
        ...(s.transitionFromPrev ? [`   FLOW FROM PREV: ${s.transitionFromPrev}`] : []),
      ].join("\n")).join("\n") + "\n"
    : "";

  let user: string;
  if (i.mode === "film") {
    user = `Create the complete explainer film scene HTML for the chosen style.

TOPIC: ${i.topic}
TITLE: ${i.title}
STYLE: ${i.styleLabel ?? styleMeta.titleEn ?? i.styleSlug} (${i.styleSlug})
DURATION: ${Number(i.duration)} seconds at ${i.fps ?? 24} fps
ASPECT: 16:9 and 9:16
${shotsLine}${captionsLine}
PIPELINE DATA CONTRACT:
- The pipeline injects \`window.__EXPLAINER_DATA__\` into the document before rendering. It contains \`{ duration, fps, title, topic, shots: [{ id, start, end, title, narration, visualPrompt }], captions: [{ start, end, text }] }\`.
- Read \`const DATA = window.__EXPLAINER_DATA__;\` at module top and use its \`duration\`, \`captions\`, \`shots\` to drive the stage and narrative beats. Do not hardcode fake narration.
- Pass \`duration: DATA.duration\` and \`captions: DATA.captions\` into \`new ExplainerStage(...)\`.
- Render every shot/time range with continuous visual evolution and transition smoothly between beats. Draw captions via \`st.drawCaptions(t, DATA.captions)\` (or the style's registered caption helper when STYLE.md forbids drawCaptions).
- Use \`st.drawText\` for the current shot's on-screen headline/number derived from the topic/beats. Keep text inside safe bounds for both aspects.
- Keep the document COMPLETE and compact: drive every beat from the injected DATA with a few shared draw helpers, limit decorative objects, and always finish the file — the closing \`</html>\` must be the last bytes. A truncated document always fails validation.

Return ONLY the complete \`\`\`html\`\`\` document.`;
  } else {
    user = `Create a complete ${Number(i.duration)}-second explainer-video scene for this topic.

TOPIC: ${i.topic}
TITLE: ${i.title}
STYLE: ${i.styleLabel ?? styleMeta.titleEn ?? i.styleSlug} (${i.styleSlug})
DURATION: exactly ${Number(i.duration)} seconds at ${i.fps ?? 24} fps
ASPECT: works in both 16:9 and 9:16 (${i.aspect === "9:16" ? "portrait is primary, but keep landscape valid" : "landscape is primary, but keep portrait valid"})
${i.narration ? `NARRATION / MESSAGE: ${i.narration}\n` : ""}
- Author 1-2 short captions (each <= 8 words) that explain the topic and fit the duration; include them in \`captions\` and draw them via \`st.drawCaptions(t, CAPTIONS)\` unless the style guide forbids it (then use \`st.drawText\`/\`drawStyledCaptions\` inside the bottom safe strip).
- Show a large, topic-specific visual metaphor and headline (the style's palette and motion language should be unmistakable). Do not reuse the reference demo's wording, title, or scene copy.
- Use a rich layered composition (style-specific background, large hero illustrative/geometric/3D object/panel spanning 55-85% of safe area, accents, labels) with clear motion across the 5 seconds. Keep code compact (<= 380 lines) and fast to boot (no heavy external assets; use light procedural Three.js only if the style truly needs 3D).
- Ensure frame 0 is already composed; animate continuously through exactly ${Number(i.duration)} seconds with at least two beats. All events stay inside [0, ${Number(i.duration)}].
- Use the stage's built-in animation loop: NO requestAnimationFrame, NO setInterval, NO extra resize handlers; seekTo(t) must redraw the complete frame synchronously.

Return ONLY the complete \`\`\`html\`\`\` document.`;
  }

  if (i.feedback) {
    user += `\n\nYOUR PREVIOUS ATTEMPT FAILED VALIDATION — fix every issue and return the COMPLETE corrected HTML:\n${i.feedback}`;
    if (i.previousHtml) {
      user += `\n\nPREVIOUS HTML (for repair reference):\n\`\`\`html\n${i.previousHtml.slice(0, 24000)}\n\`\`\``;
    }
  }
  return { system, user };
}
