/**
 * Author an explainer-video scene through the local OpenAI-compatible endpoint
 * or via the configured LLM provider chain, lint + validate in headless Chrome, and repair.
 */
import { writeFileSync } from "node:fs";
import { buildExplainerPrompt, type ExplainerPromptInput } from "./prompt.ts";
import { callLocalOpenAI, type LocalCompletion } from "./llm.ts";
import { activeModelOf, completeText } from "../providers/llm.ts";
import { extractHtml, lintExplainerHtml, validateExplainerScene, type ValidationReport } from "./runtime.ts";
import { requireExplainerRoot, stageSceneHtml } from "./repo.ts";
import type { ArtStyle } from "../types.ts";

export interface ExplainerData {
  duration: number;
  fps: number;
  title: string;
  topic: string;
  shots?: {
    id: string; start: number; end: number; title: string; narration: string; visualPrompt: string; onScreen?: string;
    setting?: string; subjects?: string[]; action?: string; before?: string; after?: string; groundingDetails?: string[];
    transitionFromPrev?: string; locks?: string[];
  }[];
  captions?: { start: number; end: number; text: string }[];
}

export interface GenerateExplainerInput extends Omit<ExplainerPromptInput, "root"> {
  root?: string;
  fps?: number;
  validate?: boolean;
  maxAttempts?: number;
  timeoutMs?: number;
  retries?: number;
  /** Injected into the document as window.__EXPLAINER_DATA__ when present. */
  data?: ExplainerData;
  log?: (msg: string) => void;
  onModel?: (info: { model: string; routedVia?: string; attempts: number; elapsedMs: number }) => void;
  /** LLM provider setting: "claude-cli", "anthropic", "auto", "mock", or "local-openai". When set, routes through the provider chain instead of the local endpoint. */
  provider?: string;
}

export interface GenerateExplainerResult {
  html: string;
  attempts: number;
  model: string;
  routedVia?: string;
  elapsedMs: number;
  totalMs: number;
  lint: string[];
  validation?: ValidationReport;
  provider: "local-openai" | string;  // "local-openai" when using local endpoint, otherwise the provider id
}

const DATA_TAG_RE = /<script id="explainer-data">[\s\S]*?<\/script>/;

export function injectExplainerData(html: string, data: ExplainerData): string {
  const safeJson = JSON.stringify(data).replace(/<\//g, "<\\/");
  const tag = `<script id="explainer-data">window.__EXPLAINER_DATA__ = ${safeJson};</script>`;
  if (DATA_TAG_RE.test(html)) return html.replace(DATA_TAG_RE, tag);
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, m => `${m}\n${tag}`);
  return `${tag}\n${html}`;
}

export async function generateExplainerScene(input: GenerateExplainerInput): Promise<GenerateExplainerResult> {
  const root = input.root ?? requireExplainerRoot();
  const start = Date.now();
  const meta: { model: string; routedVia?: string; provider?: string; totalAttempts: number; lastElapsed: number } = { model: "", totalAttempts: 0, lastElapsed: 0 };
  let feedback: string | undefined;
  let previousHtml: string | undefined;
  let lastLint: string[] = [];
  let lastHtml = "";
  const maxAttempts = input.maxAttempts ?? 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const prompt = buildExplainerPrompt({ ...input, root, feedback, previousHtml });

    // Use the configured provider chain when one is requested, otherwise fall back to the local endpoint.
    let completion: LocalCompletion & { provider: string };
    if (input.provider && input.provider !== "local-openai") {
      const providerResult = await completeText(input.provider, {
        system: prompt.system,
        user: prompt.user,
      });
      completion = {
        text: providerResult.text,
        model: activeModelOf(providerResult.provider).model,
        elapsedMs: 0,
        attempts: providerResult.attempts.length,
        provider: providerResult.provider,
      };
      input.onModel?.({ model: completion.model, routedVia: completion.provider, attempts: completion.attempts, elapsedMs: completion.elapsedMs });
    } else {
      completion = { ...(await callLocalOpenAI({
        system: prompt.system,
        user: prompt.user,
        temperature: attempt === 1 ? 0.7 : 0.45,
        timeoutMs: input.timeoutMs ?? 400_000,
        maxTokens: 16000,
        retries: input.retries ?? 4,
        log: input.log,
      })), provider: "local-openai" };
      input.onModel?.({ model: completion.model, routedVia: completion.routedVia, attempts: completion.attempts, elapsedMs: completion.elapsedMs });
    }
    meta.model = completion.model;
    meta.routedVia = completion.routedVia;
    meta.provider = completion.provider;
    meta.totalAttempts += completion.attempts;
    meta.lastElapsed = completion.elapsedMs;

    let html = extractHtml(completion.text);
    if (input.data) html = injectExplainerData(html, input.data);
    lastHtml = html;
    const lint = lintExplainerHtml(html, root);
    lastLint = lint;

    if (lint.length) {
      const lintHints: string[] = [];
      if (lint.some(p => /ctx\.fillText/i.test(p))) lintHints.push("HINT: remove every `ctx.fillText` call. Draw ALL visible words with `st.drawText(text, x, y, opts)`, `st.drawChip(...)`, `st.drawParagraph(...)` or `st.drawCaptions(...)` instead.");
      if (lint.some(p => /truncated|missing closing <\/html>/i.test(p))) lintHints.push("HINT: your HTML was cut off. The LLM response was truncated at the token limit. Return COMPLETE HTML: every tag must close, every opening `{` needs a matching `}`, and the file must end with </html>. Increase token budget or remove unused code.");
      if (lint.some(p => /missing <script type="module">/i.test(p))) lintHints.push("HINT: the `<script type=\"module\">` block was not found. Include it with `st.start((t, st) => { ... })` as the main render loop, properly closed with </script> before </html>.");
      if (lint.some(p => /bare module import|importmap/i.test(p))) lintHints.push("HINT: if importing `three`, add `<script type=\"importmap\">{\"imports\":{\"three\":\"/node_modules/three/build/three.module.js\"}}</script>` inside `<head>`.");
      if (lint.some(p => /<canvas>|getElementById|querySelector/i.test(p))) lintHints.push("HINT: do not add a <canvas> tag or query a canvas; ExplainerStage owns `#explainer-canvas` and exposes `st.ctx`.");
      if (lint.some(p => /createPhysicalWorld|createThreeStage|WebGLRenderer/.test(p))) lintHints.push("HINT: 3D must be rendered every frame. For `createPhysicalWorld`, call `world.renderToStage(stage)` inside `st.start`; for `createThreeStage`, call `three.render()`; for raw Three.js, append `renderer.domElement` to `st.glContainer` and call `renderer.render(scene, camera)`.");
      if (lint.some(p => /without namespace/.test(p))) lintHints.push("HINT: Three.js constants live on the THREE namespace. Replace bare names like `RGBAFormat`/`LinearFilter`/`DoubleSide` with `THREE.RGBAFormat`/`THREE.LinearFilter`/`THREE.DoubleSide`.");
      if (lint.some(p => /CSS gradient strings|no background\/full-frame painting/i.test(p))) lintHints.push("HINT: paint the full canvas background at the top of `st.start`: `ctx.fillStyle = \"#...\"; ctx.fillRect(0, 0, W, H)` or a real `ctx.createLinearGradient(...)` with `addColorStop` and `fillRect`. Never use a `linear-gradient(...)` CSS string in canvas, and do not rely on the constructor `bg`.");
      const extra = lintHints.length ? `\n${lintHints.map(h => `- ${h}`).join("\n")}` : "";
      feedback = `Fix these static validation problems and return the COMPLETE corrected HTML:\n${lint.map(p => `- ${p}`).join("\n")}${extra}`;
      previousHtml = html.slice(0, 18000);
      input.log?.(`attempt ${attempt}/${maxAttempts}: static lint failed (${lint.length}): ${lint.slice(0, 3).join("; ")}`);
      if (attempt === maxAttempts) break;
      continue;
    }

    if (input.validate === false) {
      return {
        html, attempts: attempt, model: meta.model, ...(meta.routedVia ? { routedVia: meta.routedVia } : {}),
        elapsedMs: meta.lastElapsed, totalMs: Date.now() - start, lint, provider: meta.provider ?? "local-openai",
      };
    }

    // Stage HTML under repo/.shark/<unique>/index.html so /core/runtime/* imports resolve.
    const stageId = `gen-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const staged = stageSceneHtml(root, stageId, html);
    const report = await validateExplainerScene({
      root,
      targetAbs: staged.absPath,
      aspects: input.aspect === "9:16" || input.aspect === "16:9" ? [input.aspect, input.aspect === "9:16" ? "16:9" : "9:16"] : ["16:9", "9:16"],
      samples: input.duration <= 8 ? 5 : 7,
      duration: input.duration,
      timeoutMs: 120_000,
    });
    if (report.passed) {
      return {
        html, attempts: attempt, model: meta.model, ...(meta.routedVia ? { routedVia: meta.routedVia } : {}),
        elapsedMs: meta.lastElapsed, totalMs: Date.now() - start, lint, validation: report, provider: meta.provider ?? "local-openai",
      };
    }
    const problems = report.issues.slice(0, 12);
    const hints: string[] = [];
    if (report.issues.some(p => /has already been declared/i.test(p))) hints.push("HINT: `Identifier 'X' has already been declared` means you imported X and also declared it locally (or imported the same name twice). Keep ONE import and rename/remove the duplicate const/let/function declaration.");
    if (report.issues.some(p => /Object3D\.add.*not an instance/i.test(p))) hints.push("HINT: `Object3D.add` expects a THREE.Object3D, not undefined or non-THREE objects. Check that objects are created properly (`new THREE.Mesh()`, `new THREE.Group()`, etc.) and added to the scene correctly. You cannot add plain numbers, strings, or undefined values to a scene.");
    if (report.issues.some(p => /rng\.(go|next) is not a function/i.test(p))) hints.push("HINT: `createRng(seed)` returns a PLAIN FUNCTION, not an object with methods. Call it directly: `const rng = createRng(seed); const v = rng();` to get a number in [0,1). Do NOT call `rng.go()` or `rng.next()`.");
    if (report.issues.some(p => / is not defined/i.test(p) && /THREE\b/.test(p))) hints.push("HINT: `THREE is not defined` means three.js was not imported. Add an importmap in `<head>`: `<script type=\"importmap\">{\"imports\":{\"three\":\"/node_modules/three/build/three.module.js\"}}</script>` then `import * as THREE from \"three\"`. Without the importmap, bare `\"three\"` imports fail in headless Chrome.");
    const notDefined = report.issues.map(p => p.match(/(?:Identifier ')?([A-Za-z_$][\w$]*)'? is not defined/)?.[1]).find(Boolean);
    if (notDefined) {
      if (/^(RGBA?Format|AlphaFormat|DepthFormat|.*Filter|.*Wrapping|.*Mapping|.*ToneMapping|.*ColorSpace|.*ShadowMap|DoubleSide|FrontSide|BackSide|AdditiveBlending|NormalBlending|MultiplyBlending)$/.test(notDefined)) {
        hints.push(`HINT: \`${notDefined} is not defined\` is a Three.js constant used without the namespace. Write \`THREE.${notDefined}\` (import * as THREE from "three" with an import map), or destructure \`const { ${notDefined} } = THREE;\`.`);
      } else {
        hints.push(`HINT: \`${notDefined} is not defined\` means you used \`${notDefined}\` without importing or declaring it. Import motion helpers (clamp, lerp, TAU, Easing, spring, smoothstep, createRng, noise2D, withAlpha) from "/core/runtime/motion.js", import THREE from "three" (with an import map), or declare the constant/function at module top before st.start.`);
      }
    }
    if (report.issues.some(p => /reading 'setHSL'|reading 'setRGB'|reading 'setHex'/i.test(p))) hints.push("HINT: `Cannot read properties of undefined (reading 'setHSL')` means .setHSL was called on an undefined color. A common cause is calling `scene.background.setHSL(...)` before `scene.background` exists, or using an uninitialized material/palette entry. Instead do `const c = new THREE.Color(); c.setHSL(h, s, l); scene.background = c;` (or `mesh.material.color.copy(c)`), and guard nullable objects like scene.fog/world.floor before mutating.");
    if (report.issues.some(p => /Cannot read properties of undefined \(reading '/i.test(p))) hints.push("HINT: an object was undefined before property assignment. Initialize every array entry / material / group before use, and guard optional objects (`scene.fog`, `world.floor`, array lookups) with null checks.");
    if (report.issues.some(p => /hex\.startsWith|withAlpha|lerpColor/i.test(p))) hints.push("HINT: `hex.startsWith is not a function` means withAlpha/lerpColor received a non-string. Pass hex strings like \"#ff8800\" everywhere; never pass numbers, arrays or objects to color helpers.");
    if (report.issues.some(p => /\bctx is not defined\b/.test(p))) hints.push("HINT: `ctx is not defined` means you used bare `ctx`. Declare `const ctx = st.ctx;` at the top of the draw/start function (or use `st.ctx` directly).");
    if (report.issues.some(p => /setLineDashOffset/i.test(p))) hints.push("HINT: there is no Canvas2D `setLineDashOffset` method. Use `ctx.setLineDash([...])` and set the property `ctx.lineDashOffset = n`.");
    if (report.issues.some(p => /out of frame bounds/i.test(p))) hints.push("HINT: some text landed outside the frame. Compute text positions from `stage.safe` (`safe.left/top/w/h`) and keep every box inside `safe` for both aspects; in 16:9 the frame is only 1080px tall, so never place text at fixed y > 900. Use fractions of `safe.h` or branch on `stage.isPortrait`.");
    if (report.issues.some(p => /text collision/i.test(p))) {
      const collisions = report.issues.filter(p => /text collision/i.test(p)).slice(0, 3).map(p => p.replace(/^\[[^\]]+\]\s*/, "")).join("; ");
      hints.push(`HINT: two text boxes overlap (${collisions}). Move the overlapping label OUT of the headline's band: reserve the top 25% of the safe area for the headline only; put object/axis labels in the middle band (y >= safe.top + safe.h * 0.30) or skip labels when an object rises near the top (\`if (y > safe.top + safe.h * 0.30) st.drawText(...)\`). \`safe.bottom\` is already near the bottom edge, so call \`st.drawCaptions(t, CAPTIONS)\` with default options or \`{ y: safe.bottom - 55 }\`; never use \`y: H - safe.bottom\` (that puts captions at the top over the headline). Never repeat the same words in two places.`);
    }
    if (report.issues.some(p => /frozen\/static|too empty\/sparse/i.test(p)) && /createPhysicalWorld|WebGLRenderer|THREE\.Scene/.test(html) && /ctx\.fillRect\(0,\s*0,\s*W,\s*H\)/.test(html)) {
      hints.push("HINT: you called `ctx.fillRect(0,0,W,H)` after `world.renderToStage()`, which paints an opaque rectangle over your 3D world and makes it invisible. Either: (1) Remove that fillRect and let the 3D world show through, or (2) if you need a colored background, set `scene.background = new THREE.Color(hex)` BEFORE rendering, or (3) draw ONLY text/translucent overlays on ctx after the 3D render.");
    }
    if (report.issues.some(p => /frozen\/static|too empty\/sparse/i.test(p)) && /PerspectiveCamera.*,\s*1\s*[,\)]/.test(html)) {
      hints.push("HINT: three.js camera perspective is missing aspect ratio. Use `new T.PerspectiveCamera(fov, W/H, near, far)` where W and H come from destructured `stage`. A hardcoded `1` gives a distorted square view with no depth.");
    }
    if (report.issues.some(p => /frozen\/static|too empty\/sparse/i.test(p))) {
      hints.push("HINT: the scene lacks visual content. Fill >60% of the frame with background, hero object/panel, labels, and detail. Use the style's `bg` color (from STYLE.md) for the canvas background, add a large 3D object centered or positioned for the topic, and include captions in the bottom band. The pixel-edge detection expects motion/detail >3.5 std dev.");
    }
    const colorHint = hints.length ? `\n- ${hints.join("\n- ")}` : "";
    feedback = `The previous HTML failed runtime validation in headless Chrome. Fix EVERY issue and return the COMPLETE corrected HTML:\n${problems.map(p => `- ${p}`).join("\n")}${colorHint}`;
    previousHtml = html.slice(0, 18000);
    input.log?.(`attempt ${attempt}/${maxAttempts}: runtime validation failed (${problems.length}): ${problems.slice(0, 3).join("; ")}`);
  }

  const err = new Error(`explainer scene failed validation after ${maxAttempts} attempt(s): ${lastLint.slice(0, 5).join("; ") || "see runtime issues above"}`) as Error & { lastHtml?: string };
  err.lastHtml = lastHtml;
  throw err;
}

/** Convenience: build the prompt without calling the endpoint (for tests/diagnostics). */
export function explainerStyleLabel(style: ArtStyle): string {
  return style.label;
}

export function writeSceneHtml(path: string, html: string) {
  writeFileSync(path, html);
}
