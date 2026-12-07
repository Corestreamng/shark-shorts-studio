import { copyFileSync, existsSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { ROOT, ensureDir, escapeHtml, log, readJson, round, writeJson } from "../lib/util.ts";
import { findAsset } from "../providers/image.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
import type { Project } from "../project.ts";
import type { Script, Timing, Word } from "../types.ts";

/** Group words into short caption chunks, breaking at punctuation. */
export function chunkWords(words: Word[], max: number): Word[][] {
  const chunks: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= max || /[.!?,;:]$/.test(w.text)) { chunks.push(cur); cur = []; }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

function hue(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }

export function composeStage(pr: Project, force = false) {
  if (!force && isFresh(pr, "compose")) return log.ok("layout up to date");
  log.step("compose (HyperFrames project)");
  const inputsAtStart = nodeInputs(pr, "compose");
  const script = readJson<Script>(pr.p("script.json"));
  const timing = readJson<Timing>(pr.p("timing.json"));
  const { width: W, height: H, fps } = pr.config.video;
  const th = pr.format.theme;
  const vdir = ensureDir(pr.p("video"));
  const adir = ensureDir(join(vdir, "assets"));

  copyFileSync(join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js"), join(vdir, "gsap.min.js"));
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
    if (asset) {
      const name = `${sc.id}${extname(asset).toLowerCase()}`;
      copyFileSync(asset, join(adir, name));
      media = /\.(mp4|mov|webm)$/i.test(name)
        ? `<video class="media" id="m-${sc.id}" src="assets/${name}" muted playsinline data-start="${tm.start}" data-duration="${tm.duration}" data-track-index="0"></video>`
        : `<img class="media" id="m-${sc.id}" src="assets/${name}" alt="" />`;
    } else {
      const h = hue(sc.visual.prompt);
      media = `<div class="media art" id="m-${sc.id}" style="--h:${h}">
        <i class="orb o1"></i><i class="orb o2"></i><i class="orb o3"></i>
        <p class="ph">${escapeHtml(sc.visual.prompt)}</p></div>`;
    }
    const label = sc.onScreen ?? (i === 0 ? script.hook : "");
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
    const [a, b] = mv[m] ?? mv["push-in"];
    motionTween.push(`tl.fromTo("#m-${sc.id}", ${a}, Object.assign(${b}, {duration:${d}, ease:"none"}), ${s});`);
    // Scene 1 must be fully visible on frame 0 (platforms use it as the thumbnail); later scenes cross-fade in.
    if (i > 0) motionTween.push(`tl.fromTo("#sc-${sc.id}", {opacity:0}, {opacity:1, duration:0.12, ease:"power1.out"}, ${s});`);
    if (label) motionTween.push(i === 0
      ? `tl.fromTo("#lb-${sc.id}", {y:0,opacity:1,scale:1}, {y:0,opacity:1,scale:1,duration:0.01}, 0);`
      : `tl.fromTo("#lb-${sc.id}", {y:46,opacity:0,scale:.92}, {y:0,opacity:1,scale:1,duration:0.32,ease:"back.out(1.8)"}, ${round(s + 0.08)});`);
    return `<div class="clip scene" id="sc-${sc.id}" data-start="${s}" data-duration="${d}" data-track-index="0">
      <div class="frame">${media}</div><div class="shade"></div>
      ${label ? `<div class="label" id="lb-${sc.id}">${escapeHtml(label)}</div>` : ""}
    </div>`;
  }).join("\n");

  // ---- captions
  const chunks = chunkWords(timing.words, pr.format.captionChunk);
  const capTween: string[] = [];
  const capHtml = chunks.map((ch, ci) => {
    const start = ch[0].start;
    const nextStart = chunks[ci + 1]?.[0].start ?? timing.total;
    const end = Math.max(ch[ch.length - 1].end + 0.12, Math.min(nextStart, ch[ch.length - 1].end + 0.6));
    const dur = round(Math.min(end, nextStart) - start);
    const words = ch.map((w, wi) => `<span class="w" id="w${ci}_${wi}">${escapeHtml(w.text)}</span>`).join(" ");
    capTween.push(`tl.fromTo("#c${ci}", {y:24,opacity:0,scale:.94}, {y:0,opacity:1,scale:1,duration:0.14,ease:"power3.out"}, ${round(start)});`);
    ch.forEach((w, wi) => {
      capTween.push(`tl.to("#w${ci}_${wi}", {color:"${th.accent}", scale:1.1, duration:0.08, ease:"power2.out"}, ${round(w.start)});`);
      capTween.push(`tl.to("#w${ci}_${wi}", {color:"${th.ink}", scale:1, duration:0.12, ease:"power2.in"}, ${round(Math.max(w.end, w.start + 0.1))});`);
    });
    return `<div class="clip cap ${th.captionStyle}" id="c${ci}" data-start="${round(start)}" data-duration="${dur}" data-track-index="2">${words}</div>`;
  }).join("\n");

  const wm = pr.config.channel.watermark ? `<div class="wm">${escapeHtml(pr.config.channel.handle)}</div>` : "";

  const html = `<!doctype html>
<html lang="${pr.config.voice.language}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<script src="gsap.min.js"></script>
<style>
:root{--ground:${th.ground};--ink:${th.ink};--accent:${th.accent};--accent2:${th.accent2};--font:${th.font}}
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
.cap.bar{font-size:68px;text-transform:none;font-weight:700;background:rgba(0,0,0,.55);padding:26px 34px;border-radius:18px;left:110px;right:170px}
.w{display:inline-block;color:var(--ink);transform-origin:50% 80%}
.wm{position:absolute;left:90px;top:120px;font-size:30px;font-weight:700;opacity:.55}
.bar-progress{position:absolute;left:0;top:0;height:8px;width:100%;background:var(--accent);transform-origin:0 50%}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${timing.total}" data-width="${W}" data-height="${H}" data-fps="${fps}">
${sceneHtml}
${capHtml}
${wm}
<div class="bar-progress" id="prog"></div>
<audio id="mix" src="assets/mix.m4a" data-start="0" data-duration="${timing.total}" data-track-index="9"></audio>
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
tl.fromTo("#prog", {scaleX:0}, {scaleX:1, duration:${timing.total}, ease:"none"}, 0);
${motionTween.join("\n")}
${capTween.join("\n")}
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
