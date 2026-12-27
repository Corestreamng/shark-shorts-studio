import { loadGraphic, scopeGraphic, usesCodeGraphics } from "./graphics.ts";
import { explainerRoot } from "../explainer/repo.ts";
import { filmHtmlPath, refreshFilmTiming, usesFilmMode } from "./film.ts";
import { presenterLayer } from "./presenters.ts";
import { directionCss, loadDirection } from "./direction.ts";
import { copyFileSync, existsSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { ROOT, ensureDir, escapeHtml, log, readJson, round, writeJson } from "../lib/util.ts";
import { findAsset } from "../providers/image.ts";
import { assetSource, isFresh, isPinnedAsset, nodeInputs, record } from "../engine/graph.ts";
import type { Project } from "../project.ts";
import type { Script, Timing, Word } from "../types.ts";

/** Group words into short caption chunks, breaking at punctuation and (for dialogue) whenever the speaker changes. */
export function chunkWords(words: Word[], max: number, speakers?: (string | undefined)[]): Word[][] {
  const chunks: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const speakerChange = speakers && speakers[i + 1] !== undefined && speakers[i + 1] !== speakers[i];
    if (cur.length >= max || /[.!?,;:]$/.test(w.text) || speakerChange) { chunks.push(cur); cur = []; }
  });
  if (cur.length) chunks.push(cur);
  return chunks;
}

function hue(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }

/**
 * Title entrance by art style, following HyperFrames' measured motion craft: per-word blur-in, grey-to-ink,
 * whole-line blur, a pop, or a slot roll. Scene 1 is fully visible on frame 0 (platform thumbnail); later scenes
 * alternate the style's entrance with a line blur so no two consecutive titles enter the same way.
 */
function titleIn(id: string, label: string, i: number, at: number): string[] {
  const n = label.split(/\s+/).length;
  const words = Array.from({ length: n }, (_, k) => `#${id}-${k}`);
  if (i === 0) return [`tl.set("#${id}", {opacity:1}, 0);`];
  const kind = i % 2 === 1 ? CURRENT_TITLE.value : "line-blur";
  switch (kind) {
    case "blur-words": return words.map((w, k) => `tl.fromTo("${w}", {opacity:0, filter:"blur(6px)"}, {opacity:1, filter:"blur(0px)", duration:0.13, ease:"power2.out"}, ${round(at + k * 0.067)});`);
    case "word-ink": return [`tl.set("#${id}", {opacity:1}, ${at});`, ...words.map((w, k) => `tl.fromTo("${w}", {color:"#9a9a9a"}, {color:"var(--ink)", duration:0.12, ease:"power1.out"}, ${round(at + k * 0.085)});`)];
    case "slot": return [`tl.fromTo("#${id}", {yPercent:60, opacity:0}, {yPercent:0, opacity:1, duration:0.28, ease:"expo.out"}, ${at});`];
    case "pop": return [`tl.fromTo("#${id}", {y:46, opacity:0, scale:.92}, {y:0, opacity:1, scale:1, duration:0.32, ease:"${CURRENT_ARRIVE.value}"}, ${at});`];
    default: return [`tl.fromTo("#${id}", {opacity:0, filter:"blur(8px)"}, {opacity:1, filter:"blur(0px)", duration:0.18, ease:"power2.out"}, ${at});`];
  }
}
const CURRENT_TITLE = { value: "pop" };
const CURRENT_ARRIVE = { value: "back.out(1.8)" };

function stageBackdropHtml(dir: ReturnType<typeof loadDirection>, script: Script, W: number, H: number): string {
  if (!dir) return "";
  if (dir.motif === "perspective-floor") {
    const hy = Math.round(H * 0.64);
    const vpX = Math.round(W * 0.5);
    const rays = Array.from({ length: 13 }, (_, k) => {
      const tx = Math.round((k - 6) * (W * 0.24) + vpX);
      return `<line x1="${vpX}" y1="${hy}" x2="${tx}" y2="${H}" stroke="${dir.palette.grid}" stroke-width="1.5" opacity="0.55"/>`;
    }).join("");
    const rings = Array.from({ length: 7 }, (_, k) => {
      const y = Math.round(hy + Math.pow((k + 1) / 7, 1.8) * (H - hy));
      return `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${dir.palette.grid}" stroke-width="1.2" opacity="${(0.25 + k * 0.08).toFixed(2)}"/>`;
    }).join("");
    return `<div class="stage-bg"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <radialGradient id="pf-glow" cx="50%" cy="${Math.round((hy / H) * 100)}%" r="55%">
          <stop offset="0%" stop-color="${dir.palette.accent}" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="${dir.palette.ground}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#pf-glow)"/>
      ${rays}${rings}
      <line x1="0" y1="${hy}" x2="${W}" y2="${hy}" stroke="${dir.palette.grid}" stroke-width="2" opacity="0.65"/>
    </svg></div>`;
  }
  if (dir.motif === "match-pitch") {
    const hy = Math.round(H * 0.325);
    const stripes = Array.from({ length: 12 }, (_, k) => {
      const sh = (H - hy) / 12;
      return k % 2 === 0 ? `<rect x="0" y="${Math.round(hy + k * sh)}" width="${W}" height="${Math.ceil(sh)}" fill="rgba(255,255,255,0.035)"/>` : "";
    }).join("");
    return `<div class="stage-bg"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="sb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#d5cebb"/><stop offset="100%" stop-color="#f2ede2"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="#142b47"/>
      ${stripes}
      <rect x="0" y="0" width="${W}" height="${hy}" fill="url(#sb-sky)"/>
    </svg></div>`;
  }
  if (dir.motif === "retro-desk") {
    const deskY = Math.round(H * 0.78);
    if (dir.mode === "light") {
      // Sunlit studio concrete desk keeps light high-contrast ground while embedding a recessed status scope at foot
      const monX = Math.round(W * 0.5 - 150), monY = Math.round(H * 0.805);
      return `<div class="stage-bg"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
        <defs><linearGradient id="rd-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${dir.palette.ground}"/><stop offset="100%" stop-color="#e4dfd4"/></linearGradient></defs>
        <rect width="${W}" height="${deskY}" fill="url(#rd-sun)"/>
        <g opacity="0.28">${Array.from({ length: Math.ceil(W / 72) }, (_, k) => `<line x1="${k * 72}" y1="0" x2="${k * 72}" y2="${deskY}" stroke="${dir.palette.grid}" stroke-width="1"/>`).join("")}</g>
        <rect x="0" y="${deskY}" width="${W}" height="${H - deskY}" fill="#d6cfc1"/>
        <rect x="0" y="${deskY}" width="${W}" height="6" fill="#bdb5a4"/>
        <rect x="${monX}" y="${monY}" width="300" height="175" rx="12" fill="#27272a" stroke="#18181b" stroke-width="4"/>
        <rect x="${monX + 14}" y="${monY + 14}" width="272" height="147" rx="8" fill="#0b1812" stroke="#3f3f46" stroke-width="3"/>
        <line x1="${monX + 52}" y1="${monY + 70}" x2="${monX + 140}" y2="${monY + 70}" stroke="#86efac" stroke-width="6"/>
        <line x1="${monX + 52}" y1="${monY + 105}" x2="${monX + 225}" y2="${monY + 105}" stroke="#4ade80" stroke-width="6"/>
      </svg></div>`;
    }
    const planks = Array.from({ length: Math.ceil(W / 44) }, (_, k) => `<line x1="${k * 44}" y1="0" x2="${k * 44}" y2="${deskY}" stroke="#041315" stroke-width="2" opacity="0.55"/>`).join("");
    const monX = Math.round(W * 0.5 - 230), monY = Math.round(H * 0.565);
    const title = escapeHtml((script.title || "SYSTEM ANALYSIS").toUpperCase().slice(0, 44));
    const sub = escapeHtml((dir.concept.replace(/\s+house look$/i, "") + " · ANALYSIS").toUpperCase().slice(0, 34));
    const headY = W > H ? 34 : 152;
    return `<div class="stage-bg"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="rd-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#051719"/><stop offset="100%" stop-color="#0f3335"/></linearGradient></defs>
      <rect width="${W}" height="${deskY}" fill="url(#rd-wall)"/>
      ${planks}
      <g opacity="0.65">
        <rect x="70" y="90" width="290" height="440" fill="#071222" stroke="#1b3e42" stroke-width="10"/>
        <rect x="92" y="210" width="64" height="320" fill="#0e1e36"/>
        <rect x="172" y="150" width="76" height="380" fill="#0a1729"/>
        <rect x="262" y="250" width="78" height="280" fill="#102540"/>
        <rect x="110" y="245" width="12" height="14" fill="#fbbf24"/><rect x="132" y="285" width="12" height="14" fill="#fbbf24"/>
        <rect x="192" y="190" width="12" height="14" fill="#fbbf24"/><rect x="214" y="235" width="12" height="14" fill="#fde047"/>
        <rect x="280" y="290" width="12" height="14" fill="#fbbf24"/><rect x="210" y="90" width="8" height="440" fill="#1b3e42"/>
        <line x1="70" y1="310" x2="360" y2="310" stroke="#1b3e42" stroke-width="8"/>
      </g>
      <g opacity="0.88">
        <rect x="${monX}" y="${monY}" width="460" height="350" rx="14" fill="#7c7565" stroke="#2c2924" stroke-width="6"/>
        <rect x="${monX + 26}" y="${monY + 26}" width="408" height="270" rx="10" fill="#0b1812" stroke="#3c372f" stroke-width="6"/>
        <line x1="${monX + 120}" y1="${monY + 125}" x2="${monX + 195}" y2="${monY + 125}" stroke="#86efac" stroke-width="10"/>
        <line x1="${monX + 265}" y1="${monY + 125}" x2="${monX + 340}" y2="${monY + 125}" stroke="#86efac" stroke-width="10"/>
        <line x1="${monX + 185}" y1="${monY + 205}" x2="${monX + 275}" y2="${monY + 205}" stroke="#4ade80" stroke-width="10"/>
        <rect x="${monX + 70}" y="${monY + 350}" width="320" height="46" fill="#5d584b" stroke="#2c2924" stroke-width="5"/>
      </g>
      <rect x="0" y="${deskY}" width="${W}" height="${H - deskY}" fill="#442d1a"/>
      <rect x="0" y="${deskY}" width="${W}" height="14" fill="#634328"/>
      <rect x="145" y="${deskY - 34}" width="66" height="34" rx="4" fill="#eab308"/>
      <rect x="225" y="${deskY - 34}" width="66" height="34" rx="4" fill="#22c55e"/>
      <rect x="305" y="${deskY - 34}" width="66" height="34" rx="4" fill="#38bdf8"/>
      <rect x="${Math.round(W * 0.5 - 320)}" y="${headY}" width="640" height="106" rx="6" fill="#131e2b" stroke="#64748b" stroke-width="4"/>
      <text x="${Math.round(W * 0.5)}" y="${headY + 64}" text-anchor="middle" fill="#fef08a" font-family="'IBM Plex Mono', monospace" font-size="30" font-weight="800" letter-spacing="2">${title}</text>
      <rect x="${Math.round(W * 0.5 - 230)}" y="${headY + 114}" width="460" height="34" rx="4" fill="#131e2b" stroke="#475569" stroke-width="3"/>
      <text x="${Math.round(W * 0.5)}" y="${headY + 138}" text-anchor="middle" fill="#f8fafc" font-family="'IBM Plex Mono', monospace" font-size="20" font-weight="700" letter-spacing="2">${sub}</text>
    </svg></div>`;
  }
  return "";
}

export function composeStage(pr: Project, force = false) {
  if (!force && isFresh(pr, "compose")) return log.ok("layout up to date");
  log.step("compose (HyperFrames project)");
  const inputsAtStart = nodeInputs(pr, "compose");
  const script = readJson<Script>(pr.p("script.json"));
  const timing = readJson<Timing>(pr.p("timing.json"));
  // Continuous template film mode: sync exact Kokoro timestamps & captions into video/film.html.
  // A scene the user supplied their own file for switches the video to scene-by-scene, so the film would hide it.
  if (usesFilmMode(pr) && existsSync(filmHtmlPath(pr)) && !script.scenes.some(sc => isPinnedAsset(assetSource(pr, sc.id)))) {
    const vdir = ensureDir(pr.p("video"));
    const adir = ensureDir(join(vdir, "assets"));
    if (existsSync(pr.p("audio", "mix.m4a"))) copyFileSync(pr.p("audio", "mix.m4a"), join(adir, "mix.m4a"));
    refreshFilmTiming(pr);
    writeJson(join(vdir, "meta.json"), { id: pr.slug, name: script.title, mode: "continuous-film", style: pr.style?.id, createdAt: new Date().toISOString() });
    record(pr, "compose", inputsAtStart);
    return log.ok(`continuous film synced → video/film.html (${pr.style?.label}, ${timing.total}s)`);
  }
  const { width: W, height: H, fps } = pr.config.video;
  const th = pr.format.theme;
  const st = pr.style?.motion ?? { camera: "none", arrive: "back.out(1.8)", title: "pop", transition: "fade", pace: "steady" };
  const texture = pr.style?.texture ?? "none";
  const isExplainer = pr.format.id === "explainer" || pr.format.id === "howto";
  CURRENT_TITLE.value = st.title; CURRENT_ARRIVE.value = st.arrive;
  const vdir = ensureDir(pr.p("video"));
  const adir = ensureDir(join(vdir, "assets"));

  copyFileSync(join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js"), join(vdir, "gsap.min.js"));
  const codeGfx = usesCodeGraphics(pr);
  if (codeGfx) {
    for (const pl of ["DrawSVGPlugin", "MotionPathPlugin"]) copyFileSync(join(ROOT, "node_modules", "gsap", "dist", `${pl}.min.js`), join(vdir, `${pl}.min.js`));
    copyFileSync(join(ROOT, "src", "pipeline", "kit.js"), join(vdir, "kit.js"));
    const threeSrc = join(explainerRoot(), "node_modules", "three", "build", "three.module.js");
    if (existsSync(threeSrc)) copyFileSync(threeSrc, join(vdir, "three.module.js"));
  }
  const gfxJs: string[] = [];
  copyFileSync(pr.p("audio", "mix.m4a"), join(adir, "mix.m4a"));
  writeJson(join(vdir, "meta.json"), { id: pr.slug, name: script.title, createdAt: new Date().toISOString() });
  writeJson(join(vdir, "hyperframes.json"), {
    $schema: "https://hyperframes.heygen.com/schema/hyperframes.json",
    registry: "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
    paths: { blocks: "compositions", components: "compositions/components", assets: "assets" },
    media: { autoProxy: true },
  });

  // ---- scene layers
  const motionTween: string[] = [];
  const sceneHtml = script.scenes.map((sc, i) => {
    const tm = timing.scenes[i];
    const asset = findAsset(pr.p("assets"), sc.id);
    let media: string;
    const gfx = !asset && codeGfx ? loadGraphic(pr, sc.id) : null;
    if (gfx) {
      const g = scopeGraphic(gfx, sc.id);
      media = `<div class="media gfx" id="m-${sc.id}"><div class="gfx-in" id="gfx-${sc.id}" data-start="${tm.start}" data-dur="${tm.duration}">${g.html}</div></div>`;
      // Words of this scene → absolute times, so the diagram reacts to the exact word being spoken.
      const ws = timing.words.filter(w => w.start >= tm.start - 0.01 && w.start < tm.start + tm.duration - 0.01).map(w => round(w.start));
      const n = sc.narration.trim().split(/\s+/).filter(Boolean).length;
      const map = Array.from({ length: n }, (_, k) => ws.length ? ws[Math.min(ws.length - 1, Math.round(k * (ws.length - 1) / Math.max(1, n - 1)))] : tm.start);
      if (ws.length === n) for (let k = 0; k < n; k++) map[k] = ws[k];
      gfxJs.push(`try{(function(tl,$,at,D,W,H,K){\n${g.js}\n})(tl,function(q){return document.querySelectorAll(scopeSel("${sc.id}",q))},function(i){var m=${JSON.stringify(map)};i=Math.max(0,Math.min(m.length-1,Math.round(i)));return m[i]},${tm.duration},${W},${H},makeKit("${sc.id}"));}catch(e){console.error("graphic ${sc.id}",e)}`);
    } else if (asset) {
      const name = `${sc.id}${extname(asset).toLowerCase()}`;
      copyFileSync(asset, join(adir, name));
      media = /\.(mp4|mov|webm)$/i.test(name)
        ? `<video class="media" id="m-${sc.id}" src="assets/${name}" muted playsinline data-start="${tm.start}" data-duration="${tm.duration}" data-track-index="0"></video>`
        : `<img class="media" id="m-${sc.id}" src="assets/${name}" alt="" />`;
    } else {
      const h = hue(sc.visual.prompt);
      // Never bake raw visual.prompt prose onto a rendered video frame; show a clean non-leaking placeholder badge.
      // qa.ts blocks publishing whenever any scene in an images-mode video is missing its real picture.
      media = `<div class="media art ${texture === "paper" || texture === "grid" ? "art-paper" : ""}" id="m-${sc.id}" style="--h:${h}">
        <i class="orb o1"></i><i class="orb o2"></i><i class="orb o3"></i>
        <div class="ph-card"><span class="ph-tag">MISSING PICTURE · ${escapeHtml(sc.id.toUpperCase())}</span></div></div>`;
    }
    const label = gfx ? "" : sc.onScreen ?? (i === 0 && !pr.format.dialogue ? script.hook : "");
    const m = sc.visual.motion ?? pr.format.motionPool[i % pr.format.motionPool.length];
    const d = tm.duration, s = tm.start;
    const mv: Record<string, [string, string]> = {
      "push-in": ["{scale:1.0,x:0,y:0}", "{scale:1.14,x:0,y:0}"],
      "pull-out": ["{scale:1.16,x:0,y:0}", "{scale:1.0,x:0,y:0}"],
      "pan-left": ["{scale:1.12,x:36,y:0}", "{scale:1.12,x:-36,y:0}"],
      "pan-right": ["{scale:1.12,x:-36,y:0}", "{scale:1.12,x:36,y:0}"],
      "rise": ["{scale:1.12,x:0,y:40}", "{scale:1.12,x:0,y:-40}"],
      "static": ["{scale:1,x:0,y:0}", "{scale:1,x:0,y:0}"],
    };
    const [a, b] = gfx
      ? (pr.styleOptions.motionIntensity === "calm" ? ["{scale:1,x:0,y:0}", "{scale:1.015,x:0,y:-4}"]
        : pr.styleOptions.motionIntensity === "energetic" ? ["{scale:1,x:0,y:0}", "{scale:1.06,x:0,y:-16}"]
        : ["{scale:1,x:0,y:0}", "{scale:1.035,x:0,y:-10}"])
      : mv[m] ?? mv["push-in"];
    motionTween.push(`tl.fromTo("#m-${sc.id}", ${a}, Object.assign(${b}, {duration:${d}, ease:"${st.camera}"}), ${s});`);
    // Scene 1 must be fully visible on frame 0 (platforms use it as the thumbnail); later scenes cross-fade in.
    if (i > 0 && st.transition === "fade") motionTween.push(`tl.fromTo("#sc-${sc.id}", {opacity:0}, {opacity:1, duration:0.18, ease:"power1.out"}, ${s});`);
    if (i > 0 && st.transition === "wipe") motionTween.push(`tl.fromTo("#sc-${sc.id}", {clipPath:"inset(0% 0% 0% 100%)"}, {clipPath:"inset(0% 0% 0% 0%)", duration:0.32, ease:"power3.inOut"}, ${round(Math.max(0, s - 0.16))});`);
    if (label) motionTween.push(...titleIn(`lb-${sc.id}`, label, i, i === 0 ? 0 : round(s + 0.08)));
    return `<div class="clip scene" id="sc-${sc.id}" data-start="${s}" data-duration="${d}" data-track-index="0">
      <div class="frame">${media}</div>${gfx ? "" : `<div class="shade"></div>`}
      ${label ? `<div class="label${isExplainer && i > 0 ? " callout" : ""}" id="lb-${sc.id}">${label.split(/\s+/).map((w, wi) => `<span class="lw" id="lb-${sc.id}-${wi}">${escapeHtml(w)}</span>`).join(" ")}</div>` : ""}
    </div>`;
  }).join("\n");

  // ---- captions
  // Dialogue: which cast member speaks each word (word order matches the lines), so captions take their colour.
  const speakers: (string | undefined)[] = [];
  for (const sc of script.scenes) {
    if (sc.lines?.length) for (const l of sc.lines) for (const _ of l.text.trim().split(/\s+/).filter(Boolean)) speakers.push(l.speaker);
    else for (const _ of sc.narration.trim().split(/\s+/).filter(Boolean)) speakers.push(undefined);
  }
  const hasDialogue = script.scenes.some(sc => sc.lines?.length) && speakers.length === timing.words.length;
  const castIdx = new Map((script.cast ?? []).map((c, k) => [c.id, k]));
  const dir = codeGfx ? loadDirection(pr) : null;
  const fill = th.captionStyle === "serif-fill" || !!dir;
  const fillClass = dir?.captionStyle ?? "serif-fill", fillInk = dir?.palette.ink ?? th.ink;
  const chunks = chunkWords(timing.words, pr.style?.captionChunk ?? pr.format.captionChunk, hasDialogue ? speakers : undefined);
  let wordCursor = 0;
  const capTween: string[] = [];
  const capHtml = chunks.map((ch, ci) => {
    const start = ch[0].start;
    const nextStart = chunks[ci + 1]?.[0].start ?? timing.total;
    const end = Math.max(ch[ch.length - 1].end + 0.12, Math.min(nextStart, ch[ch.length - 1].end + 0.6));
    const dur = round(Math.min(end, nextStart) - start);
    const spk = hasDialogue ? speakers[wordCursor] : undefined;
    const spkClass = spk && spk !== "narrator" ? ` spk spk${(castIdx.get(spk) ?? 0) % 4}` : spk === "narrator" ? " narr" : "";
    const words = ch.map((w, wi) => `<span class="w" id="w${ci}_${wi}">${escapeHtml(w.text)}</span>`).join(" ");
    const spkTag = fillClass === "arcade-outline" && spk && spk !== "narrator" ? `<span class="spk-tag">■ ${escapeHtml(spk.toUpperCase())}</span>` : "";
    if (fill) {
      const capStart = fillClass === "paper-card" || fillClass === "arcade-outline" ? round(start) : round(Math.max(0, start - 0.05));
      const capEnd = ci < chunks.length - 1 ? Math.max(capStart + 0.08, Math.min(end, nextStart - 0.03)) : end;
      const capDur = round(capEnd - capStart);
      if (fillClass === "paper-card") {
        capTween.push(`tl.fromTo("#c${ci}", {opacity:0,y:8,scale:.98}, {opacity:1,y:0,scale:1,duration:0.12,ease:"power2.out"}, ${capStart});`);
        ch.forEach((w, wi) => {
          capTween.push(`tl.to("#w${ci}_${wi}", {color:"${dir?.palette.accent ?? "#b91c1c"}", textDecoration:"underline", textDecorationThickness:"4px", textUnderlineOffset:"6px", duration:0.06, ease:"power1.out"}, ${round(w.start)});`);
          if (wi < ch.length - 1) capTween.push(`tl.to("#w${ci}_${wi}", {color:"#14213d", textDecoration:"none", duration:0.06, ease:"power1.in"}, ${round(Math.max(w.end, w.start + 0.12))});`);
        });
      } else if (fillClass === "arcade-outline") {
        capTween.push(`tl.fromTo("#c${ci}", {opacity:0,y:14,scale:.94}, {opacity:1,y:0,scale:1,duration:0.12,ease:"back.out(1.4)"}, ${capStart});`);
        ch.forEach((w, wi) => {
          capTween.push(`tl.to("#w${ci}_${wi}", {color:"${dir?.palette.accent ?? "#86efac"}", scale:1.06, duration:0.08, ease:"power2.out"}, ${round(w.start)});`);
          capTween.push(`tl.to("#w${ci}_${wi}", {color:"#f8fafc", scale:1, duration:0.10, ease:"power2.in"}, ${round(Math.max(w.end, w.start + 0.1))});`);
        });
      } else {
        // Serif/sans "read-along": the whole line appears dim, each word fills to full ink as it is spoken and stays lit.
        capTween.push(`tl.fromTo("#c${ci}", {opacity:0,y:8}, {opacity:1,y:0,duration:0.22,ease:"power2.out"}, ${capStart});`);
        ch.forEach((w, wi) => capTween.push(`tl.to("#w${ci}_${wi}", {color:"${fillInk}", duration:0.18, ease:"power1.out"}, ${round(w.start)});`));
      }
      wordCursor += ch.length;
      return `<div class="clip cap ${fillClass}${spkClass}" id="c${ci}" data-start="${capStart}" data-duration="${capDur}" data-track-index="2">${spkTag}${words}</div>`;
    }
    capTween.push(`tl.fromTo("#c${ci}", {y:24,opacity:0,scale:.94}, {y:0,opacity:1,scale:1,duration:0.14,ease:"power3.out"}, ${round(start)});`);
    ch.forEach((w, wi) => {
      capTween.push(`tl.to("#w${ci}_${wi}", {color:"${th.accent}", scale:1.1, duration:0.08, ease:"power2.out"}, ${round(w.start)});`);
      capTween.push(`tl.to("#w${ci}_${wi}", {color:"${th.ink}", scale:1, duration:0.12, ease:"power2.in"}, ${round(Math.max(w.end, w.start + 0.1))});`);
    });
    wordCursor += ch.length;
    return `<div class="clip cap ${th.captionStyle}${spkClass}" id="c${ci}" data-start="${round(start)}" data-duration="${dur}" data-track-index="2">${words}</div>`;
  }).join("\n");

  const pres = presenterLayer(pr, script, timing, vdir);
  // Skip rendering the default placeholder handle "@mychannel" so it never pollutes compositions or triggers safe-zone warnings.
  const handle = (pr.config.channel.handle ?? "").trim();
  const wm = pr.config.channel.watermark && handle && handle !== "@mychannel" ? `<div class="wm">${escapeHtml(handle)}</div>` : "";

  const html = `<!doctype html>
<html lang="${pr.config.voice.language}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<script src="gsap.min.js"></script>${codeGfx ? `\n<script src="DrawSVGPlugin.min.js"></script>\n<script src="MotionPathPlugin.min.js"></script>\n<script src="kit.js"></script>` : ""}
<style>
:root{--ground:${th.ground};--ink:${th.ink};--accent:${th.accent};--accent2:${th.accent2};--dim:#8a8f99;--grid:#2e323a;--faint:#1c1f25;--font:${th.font.includes(",") ? th.font : `'${th.font}', Inter, sans-serif`}}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:var(--ground)}
#root{position:relative;width:${W}px;height:${H}px;overflow:hidden;font-family:var(--font);color:var(--ink)}
.scene{position:absolute;inset:0;z-index:2}
.stage-bg{position:absolute;inset:0;pointer-events:none;z-index:0}
.frame{position:absolute;inset:0;overflow:hidden}
.media{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;transform-origin:50% 50%}
.art{inset:0;width:100%;height:100%;background:radial-gradient(120% 90% at 30% 20%,hsl(var(--h) 70% 38%),hsl(calc(var(--h) + 50) 60% 14%) 70%);overflow:hidden}
.orb{position:absolute;border-radius:50%;filter:blur(40px);opacity:.45}
.o1{width:820px;height:820px;left:-200px;top:260px;background:hsl(calc(var(--h) + 30) 80% 55%)}
.o2{width:640px;height:640px;right:-160px;top:900px;background:hsl(calc(var(--h) - 40) 80% 50%)}
.o3{width:520px;height:520px;left:260px;bottom:120px;background:hsl(calc(var(--h) + 90) 70% 60%)}
.ph-card{position:absolute;left:${W > H ? "140px" : "90px"};right:${W > H ? "140px" : "90px"};top:50%;transform:translateY(-50%);padding:${W > H ? "28px 36px" : "24px 28px"};border-radius:16px;border:2px dashed rgba(255,255,255,.35);background:rgba(0,0,0,.38);backdrop-filter:blur(6px);text-align:center;max-width:${W > H ? "1280px" : "860px"};margin:0 auto;overflow:hidden}
.art-paper .ph-card{background:rgba(255,255,255,.72);border-color:rgba(20,20,20,.3)}
.ph-tag{display:inline-block;font-family:'IBM Plex Mono',monospace;font-size:${W > H ? "22px" : "24px"};font-weight:700;letter-spacing:.12em;padding:6px 14px;border-radius:999px;background:var(--accent);color:var(--ground);margin-bottom:14px}
.ph{font-size:${W > H ? "28px" : "30px"};line-height:1.35;opacity:.82;font-style:italic;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.45) 0%,rgba(0,0,0,0) 30%,rgba(0,0,0,0) 48%,rgba(0,0,0,.7) 100%)}
/* Safe zones: keep text out of top ~170px and bottom ~420px (platform UI) and right 140px rail. */
.label{position:absolute;left:90px;right:150px;top:210px;font-size:84px;font-weight:900;line-height:1.02;letter-spacing:-.02em;text-transform:uppercase;text-shadow:0 6px 30px rgba(0,0,0,.6)}
.cap{position:absolute;left:90px;right:150px;bottom:520px;text-align:center;font-size:92px;font-weight:900;line-height:1.1;letter-spacing:-.01em;text-transform:uppercase;text-shadow:0 6px 24px rgba(0,0,0,.75),0 0 3px rgba(0,0,0,.9);z-index:6}
.cap.bar-light{font-size:66px;text-transform:none;font-weight:800;background:rgba(255,255,255,.88);color:#151515;padding:24px 32px;border-radius:18px;left:110px;right:170px;text-shadow:none}
.cap.bar-light .w{color:#151515}
.cap.spk0{border-left:10px solid var(--accent);padding-left:24px}
.cap.spk1{border-left:10px solid var(--accent2);padding-left:24px}
.cap.spk2{border-left:10px solid #9bdeac;padding-left:24px}
.cap.spk3{border-left:10px solid #c3a6ff;padding-left:24px}
.cap.narr{font-style:italic;font-weight:700;text-transform:none;opacity:.92}
.label .lw{display:inline-block}
.label.callout{top:auto;bottom:760px;left:90px;right:auto;max-width:760px;font-size:54px;text-transform:none;font-weight:800;background:var(--accent);color:var(--ground);padding:18px 28px;border-radius:16px;text-shadow:none;box-shadow:0 10px 40px rgba(0,0,0,.35)}
.art-paper{background:var(--ground)}
.art-paper .orb{filter:none;opacity:.18;border:6px solid var(--ink);background:transparent}
.tex{position:absolute;inset:0;pointer-events:none;z-index:5}
.tex.grain{opacity:.10;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' seed='7'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");mix-blend-mode:overlay}
.tex.paper{opacity:.22;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320'><filter id='p'><feTurbulence type='fractalNoise' baseFrequency='.035' numOctaves='3' seed='3'/><feColorMatrix values='0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .28  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23p)'/></svg>");mix-blend-mode:multiply}
.tex.grid{opacity:.16;background-image:repeating-linear-gradient(0deg,var(--ink) 0 2px,transparent 2px 60px),repeating-linear-gradient(90deg,var(--ink) 0 2px,transparent 2px 60px)}
.cap.bar{font-size:68px;text-transform:none;font-weight:700;background:rgba(0,0,0,.55);padding:26px 34px;border-radius:18px;left:110px;right:170px}
.w{display:inline-block;color:var(--ink);transform-origin:50% 80%;margin:0 .06em}
.gfx{inset:0;width:100%;height:100%;background:transparent}
.gfx-in{position:absolute;inset:0}
.gfx-in svg{overflow:visible}
${W > H ? `.gfx-in{display:flex;align-items:center;justify-content:center}
.gfx-in svg{width:100%;height:100%;max-width:100%;max-height:100%}
.cap{bottom:90px;left:160px;right:160px;font-size:64px}
.cap.serif-fill{top:64px;bottom:auto;left:160px;right:160px;font-size:48px}
.label{top:96px;left:120px;right:120px;font-size:68px}` : ""}
.gfx-in,.gfx-in .serif,.gfx-in [font-family*="Garamond"]{font-family:'EB Garamond',Georgia,serif}
.gfx-in .mono,.gfx-in [font-family*="Mono"],.gfx-in [font-family*="mono"]{font-family:'IBM Plex Mono',monospace}
.cap.serif-fill{${W > H ? `top:44px;bottom:auto;left:160px;right:160px;font-size:46px` : `top:300px;bottom:auto;left:130px;right:170px;font-size:60px`};font-family:'EB Garamond',Georgia,serif;font-weight:500;line-height:1.2;letter-spacing:0;text-transform:none;text-shadow:0 2px 18px rgba(0,0,0,.9)}
.cap.serif-fill .w{color:#6a6e77;margin:0 .1em}
.wm{position:absolute;${W > H ? "left:140px;top:44px" : "left:130px;top:185px"};font-size:28px;font-weight:700;opacity:.55;pointer-events:none}
${pres.css}
${dir ? directionCss(dir, W, H) : ""}
.gfx{background:transparent!important}
.bar-progress{position:absolute;left:0;top:0;height:8px;width:100%;background:var(--accent);transform-origin:0 50%}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${timing.total}" data-width="${W}" data-height="${H}" data-fps="${fps}">
${stageBackdropHtml(dir, script, W, H)}
${codeGfx ? `<canvas id="stage-gl" width="${W}" height="${H}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:0"></canvas>` : ""}
${sceneHtml}
${pres.html}
${capHtml}
${texture !== "none" ? `<div class="tex ${texture}"></div>` : ""}
${wm}
${codeGfx ? "" : `<div class="bar-progress" id="prog"></div>`}
<audio id="mix" src="assets/mix.m4a" data-start="0" data-duration="${timing.total}" data-track-index="9"></audio>
</div>
${codeGfx && existsSync(join(vdir, "three.module.js")) ? `<script type="module">\nimport * as THREE from "./three.module.js";\nwindow.THREE = THREE;` : `<script>`}
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${codeGfx ? `if (window.DrawSVGPlugin) gsap.registerPlugin(DrawSVGPlugin); if (window.MotionPathPlugin) gsap.registerPlugin(MotionPathPlugin);
function scopeSel(sid,q){return String(q).replace(/#g-/g,"#"+sid+"-g-").replace(/(^|[\\s,>+~])\\.g-/g,"$1#gfx-"+sid+" .g-")}
tl.eventCallback("onUpdate", function () { if (window.__STUDIO_3D && window.__STUDIO_3D.renderAt) window.__STUDIO_3D.renderAt(tl.time()); });` : `tl.fromTo("#prog", {scaleX:0}, {scaleX:1, duration:${timing.total}, ease:"none"}, 0);`}
${motionTween.join("\n")}
${capTween.join("\n")}
${gfxJs.join("\n")}
${pres.js.join("\n")}
window.__timelines["main"] = tl;
tl.seek(0);
if (window.__STUDIO_3D && window.__STUDIO_3D.renderAt) window.__STUDIO_3D.renderAt(0);
</script>
</body>
</html>
`;
  writeFileSync(join(vdir, "index.html"), html);
  record(pr, "compose", inputsAtStart);
  log.ok(`${script.scenes.length} scenes, ${chunks.length} caption chunks → video/index.html (${W}x${H}@${fps}, ${timing.total}s)`);
}
