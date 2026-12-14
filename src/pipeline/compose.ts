import { loadGraphic, scopeGraphic, usesCodeGraphics } from "./graphics.ts";
import { presenterLayer } from "./presenters.ts";
import { directionCss, loadDirection } from "./direction.ts";
import { copyFileSync, existsSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { ROOT, ensureDir, escapeHtml, log, readJson, round, writeJson } from "../lib/util.ts";
import { findAsset } from "../providers/image.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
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

export function composeStage(pr: Project, force = false) {
  if (!force && isFresh(pr, "compose")) return log.ok("layout up to date");
  log.step("compose (HyperFrames project)");
  const inputsAtStart = nodeInputs(pr, "compose");
  const script = readJson<Script>(pr.p("script.json"));
  const timing = readJson<Timing>(pr.p("timing.json"));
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
      media = `<div class="media gfx" id="m-${sc.id}"><div class="gfx-in" id="gfx-${sc.id}">${g.html}</div></div>`;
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
      media = `<div class="media art ${texture === "paper" || texture === "grid" ? "art-paper" : ""}" id="m-${sc.id}" style="--h:${h}">
        <i class="orb o1"></i><i class="orb o2"></i><i class="orb o3"></i>
        <p class="ph">${escapeHtml(sc.visual.prompt)}</p></div>`;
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
    const words = ch.map((w, wi) => `<span class="w" id="w${ci}_${wi}">${escapeHtml(w.text)}</span>`).join(" ");
    if (fill) {
      // Serif "read-along": the whole line appears dim, each word fills to full ink as it is spoken and stays lit.
      capTween.push(`tl.fromTo("#c${ci}", {opacity:0,y:8}, {opacity:1,y:0,duration:0.22,ease:"power2.out"}, ${round(Math.max(0, start - 0.05))});`);
      ch.forEach((w, wi) => capTween.push(`tl.to("#w${ci}_${wi}", {color:"${fillInk}", duration:0.18, ease:"power1.out"}, ${round(w.start)});`));
      const spk = hasDialogue ? speakers[wordCursor] : undefined; void spk;
      wordCursor += ch.length;
      return `<div class="clip cap ${fillClass}" id="c${ci}" data-start="${round(Math.max(0, start - 0.05))}" data-duration="${round(dur + 0.05)}" data-track-index="2">${words}</div>`;
    }
    capTween.push(`tl.fromTo("#c${ci}", {y:24,opacity:0,scale:.94}, {y:0,opacity:1,scale:1,duration:0.14,ease:"power3.out"}, ${round(start)});`);
    ch.forEach((w, wi) => {
      capTween.push(`tl.to("#w${ci}_${wi}", {color:"${th.accent}", scale:1.1, duration:0.08, ease:"power2.out"}, ${round(w.start)});`);
      capTween.push(`tl.to("#w${ci}_${wi}", {color:"${th.ink}", scale:1, duration:0.12, ease:"power2.in"}, ${round(Math.max(w.end, w.start + 0.1))});`);
    });
    const spk = hasDialogue ? speakers[wordCursor] : undefined;
    wordCursor += ch.length;
    const spkClass = spk && spk !== "narrator" ? ` spk spk${(castIdx.get(spk) ?? 0) % 4}` : spk === "narrator" ? " narr" : "";
    return `<div class="clip cap ${th.captionStyle}${spkClass}" id="c${ci}" data-start="${round(start)}" data-duration="${dur}" data-track-index="2">${words}</div>`;
  }).join("\n");

  const pres = presenterLayer(pr, script, timing, vdir);
  const wm = pr.config.channel.watermark ? `<div class="wm">${escapeHtml(pr.config.channel.handle)}</div>` : "";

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
.scene{position:absolute;inset:0}
.frame{position:absolute;inset:0;overflow:hidden}
.media{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;transform-origin:50% 50%}
.art{background:radial-gradient(120% 90% at 30% 20%,hsl(var(--h) 70% 38%),hsl(calc(var(--h) + 50) 60% 14%) 70%);overflow:hidden}
.orb{position:absolute;border-radius:50%;filter:blur(40px);opacity:.55}
.o1{width:820px;height:820px;left:-200px;top:260px;background:hsl(calc(var(--h) + 30) 80% 55%)}
.o2{width:640px;height:640px;right:-160px;top:900px;background:hsl(calc(var(--h) - 40) 80% 50%)}
.o3{width:520px;height:520px;left:260px;bottom:120px;background:hsl(calc(var(--h) + 90) 70% 60%)}
.ph{position:absolute;left:90px;right:90px;top:760px;font-size:34px;line-height:1.3;opacity:.55;font-style:italic}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.45) 0%,rgba(0,0,0,0) 30%,rgba(0,0,0,0) 48%,rgba(0,0,0,.7) 100%)}
/* Safe zones: keep text out of top ~170px and bottom ~420px (platform UI) and right 140px rail. */
.label{position:absolute;left:90px;right:150px;top:210px;font-size:84px;font-weight:900;line-height:1.02;letter-spacing:-.02em;text-transform:uppercase;text-shadow:0 6px 30px rgba(0,0,0,.6)}
.cap{position:absolute;left:90px;right:150px;bottom:520px;text-align:center;font-size:92px;font-weight:900;line-height:1.1;letter-spacing:-.01em;text-transform:uppercase;text-shadow:0 6px 24px rgba(0,0,0,.75),0 0 3px rgba(0,0,0,.9)}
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
.gfx{inset:0;width:100%;height:100%;background:var(--ground)}
.gfx-in{position:absolute;inset:0}
.gfx-in svg{overflow:visible}
${W > H ? `.gfx-in{display:flex;align-items:center;justify-content:center}
.gfx-in svg{width:100%;height:100%;max-width:100%;max-height:100%}
.cap{bottom:90px;left:160px;right:160px;font-size:64px}
.cap.serif-fill{top:64px;bottom:auto;left:160px;right:160px;font-size:48px}
.label{top:96px;left:120px;right:120px;font-size:68px}` : ""}
.gfx-in,.gfx-in .serif,.gfx-in [font-family*="Garamond"]{font-family:'EB Garamond',Georgia,serif}
.gfx-in .mono,.gfx-in [font-family*="Mono"],.gfx-in [font-family*="mono"]{font-family:'IBM Plex Mono',monospace}
.cap.serif-fill{top:300px;bottom:auto;left:130px;right:170px;font-family:'EB Garamond',Georgia,serif;font-size:60px;font-weight:500;line-height:1.2;letter-spacing:0;text-transform:none;text-shadow:0 2px 18px rgba(0,0,0,.9)}
.cap.serif-fill .w{color:#6a6e77;margin:0 .1em}
.wm{position:absolute;left:90px;top:120px;font-size:30px;font-weight:700;opacity:.55}
${pres.css}
${dir ? directionCss(dir) : ""}
.bar-progress{position:absolute;left:0;top:0;height:8px;width:100%;background:var(--accent);transform-origin:0 50%}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${timing.total}" data-width="${W}" data-height="${H}" data-fps="${fps}">
${sceneHtml}
${pres.html}
${capHtml}
${texture !== "none" ? `<div class="tex ${texture}"></div>` : ""}
${wm}
${codeGfx ? "" : `<div class="bar-progress" id="prog"></div>`}
<audio id="mix" src="assets/mix.m4a" data-start="0" data-duration="${timing.total}" data-track-index="9"></audio>
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${codeGfx ? `if (window.DrawSVGPlugin) gsap.registerPlugin(DrawSVGPlugin); if (window.MotionPathPlugin) gsap.registerPlugin(MotionPathPlugin);
function scopeSel(sid,q){return String(q).replace(/#g-/g,"#"+sid+"-g-").replace(/(^|[\\s,>+~])\\.g-/g,"$1#gfx-"+sid+" .g-")}` : `tl.fromTo("#prog", {scaleX:0}, {scaleX:1, duration:${timing.total}, ease:"none"}, 0);`}
${motionTween.join("\n")}
${capTween.join("\n")}
${gfxJs.join("\n")}
${pres.js.join("\n")}
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`;
  writeFileSync(join(vdir, "index.html"), html);
  record(pr, "compose", inputsAtStart);
  log.ok(`${script.scenes.length} scenes, ${chunks.length} caption chunks → video/index.html (${W}x${H}@${fps}, ${timing.total}s)`);
}
