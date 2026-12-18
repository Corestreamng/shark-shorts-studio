/**
 * Deterministic style- and semantics-aware scene diagram synthesizer.
 * Used as the offline fallback inside `generateGraphic` (`mock` / no-API mode) so EVERY style across all 10 catalog
 * categories renders rich, domain-aligned, lint-clean motion graphics natively through the studio pipeline.
 */
import type { Project } from "../project.ts";
import type { Scene, Script } from "../types.ts";
import { loadDirection, styleDirection, type Direction } from "./direction.ts";
import { presenterFor } from "./presenters.ts";

export interface SynthesizedGraphic { html: string; js: string; notes: string }

interface StageBox { x0: number; x1: number; y0: number; y1: number; cx: number; cy: number; w: number; h: number }

const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const S = (v: unknown) => JSON.stringify(String(v ?? ""));

function safeBox(pr: Project, dir: Direction): StageBox {
  const W = pr.config.video.width || 1080, H = pr.config.video.height || 1920;
  const pres = presenterFor(pr);
  let x0 = 115, x1 = W - 115;
  if (pres) {
    if (pres.look.side === "left") x0 = Math.max(x0, 260);
    else if (pres.look.side === "right") x1 = Math.min(x1, W - 260);
  }
  let y0 = 510, y1 = H - 410;
  if (dir.motif === "retro-desk") {
    x0 = Math.max(x0, 165); x1 = Math.min(x1, 915);
    y0 = 370; y1 = 1045;
  } else if (dir.captionStyle === "paper-card" || dir.captionStyle === "arcade-outline") {
    y0 = 235; y1 = H - 555;
  }
  if (W > H && dir.motif !== "retro-desk") {
    y0 = dir.captionStyle === "serif-fill" || dir.captionStyle === "sans-fill" ? 290 : 120;
    y1 = H - 240;
  }
  return { x0, x1, y0, y1, cx: Math.round((x0 + x1) / 2), cy: Math.round((y0 + y1) / 2), w: x1 - x0, h: y1 - y0 };
}

function keyPhrase(sc: Scene): string {
  if (sc.onScreen?.trim()) return sc.onScreen.trim().slice(0, 34);
  const stop = new Set(["the", "and", "that", "this", "with", "from", "your", "into", "when", "then", "they", "what", "about", "because", "there", "every"]);
  const picked = sc.narration.replace(/[^\w\s.%+-]/g, " ").split(/\s+/).filter(w => w.length > 2 && !stop.has(w.toLowerCase()));
  return (picked.slice(0, 3).join(" ") || sc.narration.split(/\s+/).slice(0, 3).join(" ")).slice(0, 30);
}

function extractNumbers(text: string): { raw: string; val: number; unit: string }[] {
  const out: { raw: string; val: number; unit: string }[] = [];
  for (const m of text.matchAll(/([+-]?\d+(?:\.\d+)?)\s*(%|km\/s|km|ns|m|x|ms|s|times|years|goals|shots|fouls)?/gi)) {
    const val = Number(m[1]);
    if (!Number.isFinite(val)) continue;
    out.push({ raw: m[0].trim(), val: Math.abs(val), unit: m[2] ?? "" });
  }
  return out;
}

function extractLabels(text: string, fallback: string[]): string[] {
  const caps = [...text.matchAll(/\b[A-Z][A-Za-z0-9-]{2,12}\b/g)].map(m => m[0]);
  const uniq = [...new Set(caps.filter(w => !/^(The|And|But|Now|When|What|Why|How|Here|This|That|Every|Your)$/.test(w)))];
  return (uniq.length >= 3 ? uniq : [...uniq, ...fallback]).slice(0, 4);
}

function wordCue(words: string[]) {
  const last = Math.max(0, words.length - 1);
  return {
    atFrac: (f: number) => Math.max(0, Math.min(last, Math.round(last * f))),
    atMatch: (re: RegExp, fbFrac: number) => {
      const idx = words.findIndex(w => re.test(w));
      return idx >= 0 ? idx : Math.max(0, Math.min(last, Math.round(last * fbFrac)));
    },
  };
}

function frameDecorator(cat: string, styleId: string, sceneIdx: number, total: number, headline: string, box: StageBox): { svg: string; js: string } {
  const fig = `FIG. ${String(sceneIdx + 1).padStart(2, "0")}/${String(total).padStart(2, "0")}`;
  const x0 = box.x0, x1 = box.x1, y0 = box.y0, y1 = box.y1;
  if (cat === "ai-tech" || cat === "diagrams-process" || styleId.includes("blueprint") || styleId.includes("stack")) {
    return {
      svg: `<g id="g-frame" opacity="0.65">
  <path d="M${x0} ${y0 + 26} L${x0} ${y0} L${x0 + 26} ${y0} M${x1 - 26} ${y0} L${x1} ${y0} L${x1} ${y0 + 26} M${x0} ${y1 - 26} L${x0} ${y1} L${x0 + 26} ${y1} M${x1 - 26} ${y1} L${x1} ${y1} L${x1} ${y1 - 26}" fill="none" stroke="var(--dim)" stroke-width="2.5"/>
  <text x="${x0 + 18}" y="${y0 + 30}" class="mono" font-size="22" letter-spacing="3" fill="var(--dim)">${fig}</text>
  <text x="${x1 - 18}" y="${y0 + 30}" text-anchor="end" class="mono" font-size="22" letter-spacing="2" fill="var(--accent2)">${esc(headline.toUpperCase())}</text>
</g>`,
      js: `tl.fromTo("#g-frame",{opacity:0},{opacity:0.7,duration:0.4,ease:"power2.out"},at(0));`,
    };
  }
  if (cat === "documentary" || cat === "cinematic-documentary") {
    return {
      svg: `<g id="g-frame">
  <rect x="${x0}" y="${y0}" width="${box.w}" height="${box.h}" fill="none" stroke="var(--grid)" stroke-width="2" stroke-dasharray="10 10"/>
  <rect x="${x0}" y="${y0}" width="210" height="38" fill="var(--accent)" opacity="0.9"/>
  <text x="${x0 + 16}" y="${y0 + 27}" class="mono" font-size="22" font-weight="700" fill="var(--ground)">ARCHIVE // ${String(sceneIdx + 1).padStart(2, "0")}</text>
</g>`,
      js: `tl.fromTo("#g-frame",{opacity:0},{opacity:0.85,duration:0.45,ease:"power2.out"},at(0));`,
    };
  }
  if (cat === "creative-brand" || cat === "print-illustration" || cat === "product-launch") {
    return {
      svg: `<g id="g-frame">
  <rect x="${x0 + 12}" y="${y0 + 12}" width="${box.w - 24}" height="${box.h - 24}" rx="12" fill="var(--accent2)" opacity="0.1"/>
  <rect x="${x0}" y="${y0}" width="${box.w - 24}" height="${box.h - 24}" rx="12" fill="none" stroke="var(--ink)" stroke-width="3" opacity="0.35"/>
  <text x="${x0 + 24}" y="${y0 + 40}" class="mono" font-size="24" font-weight="800" fill="var(--accent)">${fig} · ${esc(headline.toUpperCase())}</text>
</g>`,
      js: `tl.fromTo("#g-frame",{opacity:0,y:12},{opacity:1,y:0,duration:0.45,ease:"power2.out"},at(0));`,
    };
  }
  return {
    svg: `<g id="g-frame" opacity="0.72">
  <line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y0}" stroke="var(--grid)" stroke-width="2"/>
  <text x="${x0}" y="${y0 - 12}" class="mono" font-size="22" letter-spacing="3" fill="var(--dim)">${fig} · ${esc(headline.toUpperCase())}</text>
</g>`,
    js: `tl.fromTo("#g-frame",{opacity:0},{opacity:0.75,duration:0.35,ease:"power2.out"},at(0));`,
  };
}

/** Semantic builders: each returns { svg?, js, notes }. */
function buildTacticalScene(sc: Scene, script: Script, i: number, words: string[], dir: Direction, box: StageBox): SynthesizedGraphic {
  const cue = wordCue(words);
  const txt = `${sc.onScreen ?? ""} ${sc.visual.prompt} ${sc.narration}`;
  const isPitchStage = dir.motif === "match-pitch";
  const clockM = txt.match(/\b(\d{1,2}:\d{2})\b/);
  const scoreM = txt.match(/\b(\d+\s*[-–]\s*\d+)\b/);
  const titleStr = /Arsenal|Bournemouth/i.test(script.title + " " + txt)
    ? `ARSENAL ${scoreM ? scoreM[1].replace(/\s+/g, "") : "4-1"} BOURNEMOUTH`
    : (script.title.slice(0, 26).toUpperCase());
  const clockStr = clockM ? clockM[1] : `${String((i + 1) * 6).padStart(2, "0")}:00`;
  const turf = /48:|55:|74:|second half|turf|Ødegaard|Odegaard|Calafiori|White|Guimaraes|Guimarães/i.test(txt);
  const foulsMode = /fouls|\bcorners\b|up to 1-1|after 1-1|set pieces|free man|7 of 10/i.test(txt);
  const shotsMode = !foulsMode && (/\bshots\b|18\s*[-–]\s*13|by three/i.test(txt));
  const distMode = /metre|meter|nearest|3\.1|4\.8|6\.6/i.test(txt);

  const players = [...txt.matchAll(/(?:^|[\s,(])(Havertz|Hill|Raya|Saliba|Adams|Smith|Kluivert|Ødegaard|Odegaard|White|Calafiori|Guimarães|Guimaraes|Scott|Silva|Petrović)/gi)].map(m => m[1]);
  const mainPlayer = players[0]?.toUpperCase();
  const secondPlayer = players[1]?.toUpperCase();

  const hy = isPitchStage ? 520 : Math.round(box.y0 + 230);
  const cardY = isPitchStage ? 215 : Math.round(box.y0 + 18);

  const lines: string[] = [];
  lines.push(`K.stampCard({id:"g-head",x:165,y:${cardY},w:620,h:96,kicker:${S(titleStr)},clock:${S(clockStr)}});`);
  lines.push(`tl.fromTo("#g-head",{y:-20,opacity:0},{y:0,opacity:1,duration:0.4,ease:"power3.out"},at(0));`);

  if (shotsMode) {
    const nums = extractNumbers(txt).filter(n => !n.unit || n.unit === "shots");
    const a = nums[0]?.raw ?? "18", b = nums[1]?.raw ?? "13";
    lines.push(`K.pitch({id:"g-field",yHorizon:${hy + 60},scheme:${S(turf ? "turf" : "navy")},perspective:true});`);
    lines.push(`K.stampCard({id:"g-stat",x:195,y:${hy - 190},w:690,h:230,kicker:"SHOTS",title:${S(`${a} - ${b}`)},titleSize:102,leftTag:"HOME",rightTag:"AWAY"});`);
    for (let k = 0; k < 8; k++) {
      const px = 310 + ((k * 73) % 460), py = hy + 150 + ((k * 47) % 240);
      lines.push(`K.token({id:${S(`g-sh${k}`)},x:${px},y:${py},r:22,num:${k + 1},color:${S(k % 2 === 0 ? "#b91c1c" : "#14213d")}});`);
      lines.push(`tl.fromTo(${S(`#g-sh${k}`)},{scale:0,opacity:0,svgOrigin:${S(`${px} ${py}`)}},{scale:1,opacity:1,duration:0.35,ease:"back.out(1.6)"},at(${cue.atFrac(0.15 + k * 0.08)}));`);
    }
    lines.push(`tl.fromTo("#g-stat",{scale:0.9,opacity:0,svgOrigin:${S(`540 ${hy - 75}`)}},{scale:1,opacity:1,duration:0.45,ease:"power3.out"},at(${cue.atFrac(0.1)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `telestrator stat card ${a}-${b}` };
  }

  if (distMode) {
    const nums = extractNumbers(txt);
    const vals = [nums[0]?.val || 3.1, nums[1]?.val || 4.8, nums[2]?.val || 6.6];
    const tags = [mainPlayer || "PLAYER A", secondPlayer || "PLAYER B", "THIRD MAN"];
    lines.push(`K.stampCard({id:"g-card",x:135,y:${hy - 80},w:810,h:520,kicker:"DISTANCE TO THE SPACE"});`);
    lines.push(`K.bars({id:"g-dist",x:190,y:${hy + 30},w:700,rowH:122,items:[{label:${S(`${tags[0]} · ${vals[0]} m`)},value:${vals[0]},color:"#b91c1c"},{label:${S(`${tags[1]} · ${vals[1]} m`)},value:${vals[1]},color:"#d97706"},{label:${S(`${tags[2]} · ${vals[2]} m`)},value:${vals[2]},color:"#2563eb"}]});`);
    lines.push(`tl.fromTo("#g-card",{opacity:0,y:24},{opacity:1,y:0,duration:0.4,ease:"power2.out"},at(0));`);
    lines.push(`tl.fromTo(".g-dist-bar",{scaleX:0},{scaleX:1,duration:0.75,stagger:0.18,ease:"power2.out"},at(${cue.atFrac(0.2)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `tactical distance bars` };
  }

  if (foulsMode) {
    lines.push(`K.stampCard({id:"g-board",x:140,y:${hy - 70},w:800,h:560,kicker:${S(keyPhrase(sc).toUpperCase())}});`);
    for (let k = 0; k < 6; k++) {
      const tx = 230 + k * 124, ty = hy + 190 + (k >= 3 ? 130 : 0);
      const col = k < 4 ? "#b91c1c" : "#2563eb";
      lines.push(`K.token({id:${S(`g-ev${k}`)},x:${tx},y:${ty},r:34,kind:"stamp",num:${S(`${(k + 1) * 7}'`)},color:${S(col)}});`);
      lines.push(`tl.fromTo(${S(`#g-ev${k}`)},{scale:0,opacity:0,svgOrigin:${S(`${tx} ${ty}`)}},{scale:1,opacity:1,duration:0.35,ease:"back.out(1.7)"},at(${cue.atFrac(0.12 + k * 0.12)}));`);
    }
    lines.push(`tl.fromTo("#g-board",{opacity:0,y:20},{opacity:1,y:0,duration:0.45,ease:"power2.out"},at(0));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `match sequence timeline tokens` };
  }

  // Live tactical pitch sequence with zones, numbered tokens, and curved arrows
  const zones = /space|six-yard|box|post|gap/i.test(txt) ? [{ x: 250, y: hy + 45, w: 170, h: 125 }, { x: 660, y: hy + 45, w: 170, h: 125 }] : [];
  lines.push(`K.pitch({id:"g-pitch",yHorizon:${hy},scheme:${S(turf ? "turf" : "navy")},perspective:true,zones:${JSON.stringify(zones)}});`);
  lines.push(`K.tacticalArrow({id:"g-run1",x1:760,y1:${hy + 470},cx:690,cy:${hy + 290},x2:545,y2:${hy + 125},color:"#fb7185",width:15,dashed:true});`);
  lines.push(`K.tacticalArrow({id:"g-run2",x1:260,y1:${hy + 320},cx:360,cy:${hy + 185},x2:515,y2:${hy + 115},color:"#fde047",width:12});`);
  lines.push(`K.token({id:"g-p1",x:760,y:${hy + 470},r:34,kind:${S(mainPlayer ? "stamp" : "badge")},num:1,color:"#b91c1c",target:true${mainPlayer ? `,name:${S(mainPlayer)}` : ""}});`);
  lines.push(`K.token({id:"g-p2",x:260,y:${hy + 320},r:32,kind:${S(secondPlayer ? "stamp" : "badge")},num:8,color:"#b91c1c"${secondPlayer ? `,name:${S(secondPlayer)}` : ""}});`);
  lines.push(`K.token({id:"g-d1",x:445,y:${hy + 185},r:28,num:4,color:"#1e293b"});`);
  lines.push(`K.token({id:"g-d2",x:625,y:${hy + 215},r:28,num:5,color:"#1e293b"});`);
  lines.push(`tl.fromTo("#g-pitch",{opacity:0},{opacity:1,duration:0.35},at(0));`);
  lines.push(`tl.fromTo(["#g-p1","#g-p2","#g-d1","#g-d2"],{scale:0.3,opacity:0},{scale:1,opacity:1,stagger:0.08,duration:0.4,ease:"back.out(1.6)"},at(${cue.atFrac(0.08)}));`);
  lines.push(`K.draw(tl,"#g-run1-shaft",at(${cue.atFrac(0.28)}),0.95);`);
  lines.push(`tl.fromTo("#g-run1-head",{opacity:0,scale:0.4},{opacity:1,scale:1,duration:0.25},at(${cue.atFrac(0.45)}));`);
  lines.push(`K.draw(tl,"#g-run2-shaft",at(${cue.atFrac(0.5)}),0.85);`);
  lines.push(`tl.fromTo("#g-run2-head",{opacity:0,scale:0.4},{opacity:1,scale:1,duration:0.25},at(${cue.atFrac(0.68)}));`);
  lines.push(`tl.to("#g-p1",{x:-175,y:-270,duration:Math.max(0.8,D*0.35),ease:"power2.inOut"},at(${cue.atFrac(0.4)}));`);
  return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `tactical pitch movement (${mainPlayer ?? "attack"})` };
}

function buildRetroTechScene(sc: Scene, _script: Script, i: number, words: string[], dir: Direction, box: StageBox): SynthesizedGraphic {
  const cue = wordCue(words);
  const txt = `${sc.onScreen ?? ""} ${sc.visual.prompt} ${sc.narration}`;
  const isDesk = dir.motif === "retro-desk";
  const topY = isDesk ? box.y0 + 18 : box.y0 + 30;
  const cx = box.cx;
  const w = Math.min(640, box.w - 40);
  const x = cx - Math.round(w / 2);
  const lines: string[] = [];

  if (/summary|recap|calling, max|check the hardware spec|rumor/i.test(txt)) {
    // Let explicit rumor intro & closing recap render as terminal trace, NOT spec/shield!
    const isRecap = /summary|recap|calling/i.test(txt);
    const rowLabels = isRecap
      ? ["LOCKED: ONE FP32 AI MATH PATH", "UNLOCK: RTX 20/30/40 · +15-50% AI", "CATCH: SECURE BOOT OFF = MALWARE"]
      : [keyPhrase(sc).toUpperCase(), sc.lines?.[0]?.speaker ? `SPEAKER: ${sc.lines[0].speaker.toUpperCase()}` : "STATUS: CHECKING EVIDENCE", "TRACE: HARDWARE SPECS VERIFIED"];
    lines.push(`K.termWindow({id:"g-term",x:${x},y:${topY + 12},w:${w},h:${Math.min(500, box.h - 32)},title:${S(isRecap ? "C:\\GREG> RECAP_CHECKLIST" : "C:\\GREG> RUMOR_TRACE")},cornerColor:"#38bdf8"});`);
    rowLabels.forEach((lbl, idx) => {
      const ry = topY + 145 + idx * 105;
      lines.push(`K.badge({id:${S(`g-r${idx}`)},x:${cx},y:${ry},w:${w - 72},h:66,bg:${S(idx === 2 ? "#ef4444" : "#38bdf8")},color:${S(idx === 2 ? "#fca5a5" : "#bae6fd")},text:${S(lbl)},size:23,opacity:0.22});`);
      lines.push(`tl.fromTo(${S(`#g-r${idx}`)},{opacity:0,x:-18},{opacity:1,x:0,duration:0.4,ease:"power2.out"},at(${cue.atFrac(0.1 + idx * 0.22)}));`);
    });
    lines.push(`tl.fromTo("#g-term",{opacity:0,scale:0.95},{opacity:1,scale:1,duration:0.4},at(0));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `retro terminal log` };
  }

  if (/heat|power|fry|throttle|hotter|melt|thermals/i.test(txt)) {
    lines.push(`K.gpuCard({id:"g-gpu",x:${cx - 255},y:${topY + 28},w:510,h:175,title:"POWER & THERMALS"});`);
    lines.push(`K.thermometer({id:"g-th",x:${cx - 125},y:${topY + 255},h:210,level:0.78,color:"#ef4444"});`);
    lines.push(`K.gauge({id:"g-pwr",cx:${cx + 105},cy:${topY + 390},r:118,zones:true,valueText:"THROTTLE",label:"THERMAL LIMIT"});`);
    lines.push(`tl.fromTo(["#g-gpu","#g-th","#g-pwr"],{opacity:0,y:16},{opacity:1,y:0,stagger:0.12,duration:0.45},at(0));`);
    lines.push(`tl.to(["#g-gpu-f1","#g-gpu-f2"],{rotation:720,svgOrigin:"0 0",duration:Math.max(1.2,D-0.4),ease:"none"},at(0)+0.2);`);
    lines.push(`tl.fromTo("#g-th-level",{scaleY:0.25,transformOrigin:"50% 100%"},{scaleY:1,duration:Math.max(0.8,D*0.5),ease:"power2.out"},at(${cue.atFrac(0.2)}));`);
    lines.push(`tl.fromTo("#g-pwr-needle",{rotation:-55,svgOrigin:${S(`${cx + 105} ${topY + 390}`)}},{rotation:58,svgOrigin:${S(`${cx + 105} ${topY + 390}`)},duration:Math.max(0.8,D*0.5),ease:"power2.inOut"},at(${cue.atFrac(0.25)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `gpu + thermometer + power gauge` };
  }

  if (/on paper|15%|50%|real ai|benchmark/i.test(txt) && /games|2x|two-x|jobs/i.test(txt)) {
    lines.push(`K.termWindow({id:"g-win",x:${x},y:${topY + 12},w:${w},h:${Math.min(520, box.h - 32)},title:"BENCHMARK DELTA // OCT 2026",cornerColor:"#facc15"});`);
    lines.push(`K.bars({id:"g-bench",x:${x + 48},y:${topY + 105},w:${w - 96},rowH:115,items:[{label:"ON PAPER RATE · 2.0X",value:100,color:"#facc15"},{label:"REAL AI JOBS · +15-50%",value:42,color:"#4ade80"},{label:"PC GAMES · 0% GAIN",value:6,color:"#fb7185"}]});`);
    lines.push(`tl.fromTo("#g-win",{opacity:0,y:16},{opacity:1,y:0,duration:0.4},at(0));`);
    lines.push(`tl.fromTo(".g-bench-bar",{scaleX:0},{scaleX:1,stagger:0.18,duration:0.8,ease:"power3.out"},at(${cue.atFrac(0.15)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `benchmark comparison bars` };
  }

  if (/secure boot|malware|security|trade-off|spread|unsigned/i.test(txt)) {
    const isMalware = /malware|fake|off|risk/i.test(txt);
    lines.push(`K.shieldCard({id:"g-sh",x:${cx},y:${topY + 18},w:${Math.min(460, w)},label:"WINDOWS SECURE BOOT",pill:${S(isMalware ? "OFF" : "ON")},color:${S(isMalware ? "#ef4444" : "#22c55e")}});`);
    lines.push(`tl.fromTo("#g-sh",{scale:0.86,opacity:0,svgOrigin:${S(`${cx} ${topY + 180}`)}},{scale:1,opacity:1,duration:0.45,ease:"back.out(1.4)"},at(0));`);
    if (isMalware) {
      lines.push(`K.rubberStamp({id:"g-bad",x:${cx + 70},y:${topY + 180},w:240,h:96,text:"MALWARE RISK",color:"#dc2626",angle:-7});`);
      lines.push(`tl.fromTo("#g-bad",{scale:1.8,opacity:0,svgOrigin:${S(`${cx + 70} ${topY + 180}`)}},{scale:1,opacity:1,duration:0.35,ease:"power4.out"},at(${cue.atFrac(0.45)}));`);
    } else {
      lines.push(`K.pulse(tl,"#g-sh",at(${cue.atFrac(0.5)}));`);
    }
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `security shield check` };
  }

  if (/spec sheet|fp16|half true|secret/i.test(txt)) {
    lines.push(`K.specSheet({id:"g-spec",x:${x},y:${topY + 12},w:${w},header:"NVIDIA HARDWARE SPEC",rows:[{label:"AI MATH (FP16 ADD)",value:"FULL RATE",statusColor:"#15803d"},{label:"AI MATH (FP32 ADD)",value:"1/2 RATE",highlight:true}]});`);
    lines.push(`K.rubberStamp({id:"g-stamp",x:${cx + 95},y:${topY + 265},w:228,h:96,text:"HALF TRUE",color:"#dc2626",angle:-10});`);
    lines.push(`tl.fromTo("#g-spec",{y:24,opacity:0},{y:0,opacity:1,duration:0.45,ease:"power3.out"},at(0));`);
    lines.push(`tl.fromTo("#g-stamp",{scale:1.9,opacity:0,svgOrigin:${S(`${cx + 95} ${topY + 265}`)}},{scale:1,opacity:1,duration:0.35,ease:"power4.out"},at(${cue.atMatch(/true|secret|half|actually|catch/i, 0.45)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `spec sheet + rubber stamp verdict` };
  }

  if (/thousands|cores|matrix|silicon chip/i.test(txt)) {
    lines.push(`K.termWindow({id:"g-win",x:${x},y:${topY + 12},w:${w},h:${Math.min(520, box.h - 32)},title:"ARCHITECTURE // THOUSANDS OF CORES",cornerColor:"#4ade80"});`);
    lines.push(`K.chip({id:"g-chip",x:${cx - 170},y:${topY + 115},w:340,h:240});`);
    lines.push(`K.label({id:"g-cnt",in:"#g-stage",kind:"serif",x:${cx},y:${topY + 435},text:"0 CORES",size:54,color:"#4ade80"});`);
    lines.push(`tl.fromTo(["#g-win","#g-chip"],{opacity:0,scale:0.94},{opacity:1,scale:1,stagger:0.12,duration:0.45},at(0));`);
    lines.push(`K.count(tl,"#g-cnt",0,4096,at(${cue.atFrac(0.1)}),Math.max(0.8,D*0.5),{suffix:" CORES",digits:0});`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `silicon core grid + live counter` };
  }

  if (/GPU|unlocker|RTX|full speed|half speed|50%|flip|mod|same die|pro cards/i.test(txt)) {
    const startDeg = /full/i.test(txt) ? -55 : -10;
    const endDeg = /half|50%/i.test(txt) ? 0 : 62;
    lines.push(`K.gpuCard({id:"g-gpu",x:${cx - 255},y:${topY + 26},w:510,h:185,title:"RTX GPU HARDWARE"});`);
    lines.push(`K.gauge({id:"g-spd",cx:${cx},cy:${topY + 405},r:140,zones:true,valueText:${S(/half|50%/i.test(txt) ? "50% RATE" : "FULL SYNC")},label:"SHADER + AI PIPE"});`);
    lines.push(`tl.fromTo(["#g-gpu","#g-spd"],{opacity:0,y:16},{opacity:1,y:0,stagger:0.12,duration:0.45},at(0));`);
    lines.push(`tl.to(["#g-gpu-f1","#g-gpu-f2"],{rotation:900,svgOrigin:"0 0",duration:Math.max(1.2,D-0.3),ease:"none"},at(0)+0.2);`);
    lines.push(`tl.fromTo("#g-spd-needle",{rotation:${startDeg},svgOrigin:${S(`${cx} ${topY + 405}`)}},{rotation:${endDeg},svgOrigin:${S(`${cx} ${topY + 405}`)},duration:Math.max(0.8,D*0.5),ease:"power2.out"},at(${cue.atFrac(0.2)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `dual-fan gpu + speed gauge` };
  }

  // Fallback terminal card
  const rowLabels = [keyPhrase(sc).toUpperCase(), sc.lines?.[0]?.speaker ? `SPEAKER: ${sc.lines[0].speaker.toUpperCase()}` : "STATUS: CHECKING EVIDENCE", "TRACE: HARDWARE SPECS VERIFIED"];
  lines.push(`K.termWindow({id:"g-term",x:${x},y:${topY + 12},w:${w},h:${Math.min(500, box.h - 32)},title:${S("C:\\GREG> SYSTEM_TRACE")},cornerColor:"#38bdf8"});`);
  rowLabels.forEach((lbl, idx) => {
    const ry = topY + 145 + idx * 105;
    lines.push(`K.badge({id:${S(`g-r${idx}`)},x:${cx},y:${ry},w:${w - 72},h:66,bg:${S(idx === 2 ? "#ef4444" : "#38bdf8")},color:${S(idx === 2 ? "#fca5a5" : "#bae6fd")},text:${S(lbl)},size:23,opacity:0.22});`);
    lines.push(`tl.fromTo(${S(`#g-r${idx}`)},{opacity:0,x:-18},{opacity:1,x:0,duration:0.4,ease:"power2.out"},at(${cue.atFrac(0.1 + idx * 0.22)}));`);
  });
  lines.push(`tl.fromTo("#g-term",{opacity:0,scale:0.95},{opacity:1,scale:1,duration:0.4},at(0));`);
  return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `retro terminal log` };
}

function buildPhysicsScene(sc: Scene, words: string[], box: StageBox): SynthesizedGraphic {
  const cue = wordCue(words);
  const txt = `${sc.onScreen ?? ""} ${sc.visual.prompt} ${sc.narration}`;
  const cx = box.cx, cy = box.cy;
  const lines: string[] = [];

  if (/\bblack hole\b|schwarzschild|29\.5|0\.302|funnel/i.test(txt)) {
    lines.push(`K.orbit({id:"g-o1",cx:${cx},cy:${cy - 30},rx:340,ry:160,color:"var(--dim)",dashed:true});`);
    lines.push(`K.orbit({id:"g-o2",cx:${cx},cy:${cy - 30},rx:240,ry:112,color:"var(--accent2)"});`);
    lines.push(`K.orbit({id:"g-o3",cx:${cx},cy:${cy - 30},rx:140,ry:66,color:"var(--accent)",strokeWidth:4});`);
    lines.push(`K.globe({id:"g-bh",cx:${cx},cy:${cy - 30},r:68,light:"#111827",mid:"#030712",dark:"#000000",glow:"#f59e0b"});`);
    lines.push(`K.clock({id:"g-cf",cx:${cx - 190},cy:${cy + 275},r:62});`);
    lines.push(`K.clock({id:"g-cn",cx:${cx + 190},cy:${cy + 275},r:62});`);
    lines.push(`K.label({id:"g-rs",in:"#g-stage",kind:"serif",x:${cx},y:${cy - 235},text:${S(sc.onScreen ?? "r_s = 29.5 km")},size:54,color:"var(--accent)"});`);
    lines.push(`K.label({id:"g-lf",in:"#g-stage",x:${cx - 190},y:${cy + 372},text:"FAR RATE 0.995",size:24});`);
    lines.push(`K.label({id:"g-ln",in:"#g-stage",x:${cx + 190},y:${cy + 372},text:"NEAR 0.302",size:24,color:"var(--accent)"});`);
    lines.push(`tl.fromTo(["#g-o1","#g-o2","#g-o3","#g-bh","#g-rs"],{opacity:0,scale:0.88},{opacity:1,scale:1,stagger:0.08,duration:0.5},at(0));`);
    lines.push(`tl.fromTo(["#g-cf","#g-cn","#g-lf","#g-ln"],{opacity:0,y:16},{opacity:1,y:0,stagger:0.1,duration:0.45},at(${cue.atFrac(0.2)}));`);
    lines.push(`K.tick(tl,"g-cf",at(${cue.atFrac(0.25)}),Math.max(1,D*0.65),4);`);
    lines.push(`K.tick(tl,"g-cn",at(${cue.atFrac(0.25)}),Math.max(1,D*0.65),1.1);`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `black hole horizon & dilated clocks` };
  }

  if (/pound-rebka|hafele|nist|1959|1971|2010|\btimeline\b/i.test(txt)) {
    const milestones = ["1959 · POUND-REBKA (22.5M)", "1971 · HAFELE-KEATING JETS", "2010 · NIST 33CM LIFT", "DAILY · GPS +38 US / DAY"];
    milestones.forEach((m, k) => {
      const py = box.y0 + 130 + k * 175;
      lines.push(`K.panel({id:${S(`g-m${k}`)},x:${box.x0 + 40},y:${py},w:${box.w - 80},h:122,label:${S(m)},rx:18});`);
      lines.push(`tl.fromTo(${S(`#g-m${k}`)},{opacity:0,x:-24},{opacity:1,x:0,duration:0.45,ease:"power3.out"},at(${cue.atFrac(0.08 + k * 0.2)}));`);
    });
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `atomic clock experiment timeline` };
  }

  if (/\b(plot|graph|parabola|sideways)\b|gm\s*\/\s*r|\bfractional slowdown\b|\bthrow a ball\b/i.test(txt)) {
    const isThrow = /throw|sideways|drop|parabola|height/i.test(txt);
    const pw = Math.min(680, box.w - 110), px = cx - Math.round(pw / 2) + 25, py = cy - 210;
    const formula = isThrow
      ? `K.plot({id:"g-pl",x:${px},y:${py},w:${pw},h:400,xr:[0,40],yr:[0,10],xticks:[0,10,20,30,40],yticks:[0,5,10],xlabel:"DISTANCE (M)",ylabel:"HEIGHT (M)",f:function(x){return 9.2-0.0055*x*x;}});`
      : `K.plot({id:"g-pl",x:${px},y:${py},w:${pw},h:400,xr:[1,10],yr:[0,10],xticks:[1,4,7,10],yticks:[0,5,10],xlabel:"EARTH RADII",ylabel:"CLOCK SLOWDOWN",f:function(x){return 9.2/x;}});`;
    lines.push(formula);
    lines.push(`K.label({id:"g-eq",in:"#g-stage",kind:"serif",x:${cx},y:${py - 65},text:${S(sc.onScreen ?? (isThrow ? "HORIZONTAL DROP" : "Delta tau / tau ~ GM / r c^2"))},size:42,color:"var(--accent)"});`);
    lines.push(`tl.fromTo(["#g-pl-axes","#g-eq"],{opacity:0},{opacity:1,duration:0.45},at(0));`);
    lines.push(`K.draw(tl,"#g-pl-curve",at(${cue.atFrac(0.15)}),Math.max(0.9,D*0.5));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `labelled physics plot curve` };
  }

  if (/clock|head|feet|470|compare|rate|twin|nanosecond|tick/i.test(txt)) {
    lines.push(`K.clock({id:"g-ca",cx:${cx - 175},cy:${cy - 40},r:108});`);
    lines.push(`K.clock({id:"g-cb",cx:${cx + 175},cy:${cy - 40},r:108});`);
    lines.push(`K.label({id:"g-la",in:"#g-stage",x:${cx - 175},y:${cy + 125},text:"HIGHER (FASTER)",size:24,color:"var(--accent2)"});`);
    lines.push(`K.label({id:"g-lb",in:"#g-stage",x:${cx + 175},y:${cy + 125},text:"DEEPER (SLOWER)",size:24,color:"var(--accent)"});`);
    lines.push(`K.label({id:"g-dl",in:"#g-stage",kind:"serif",x:${cx},y:${cy - 220},text:${S(sc.onScreen ?? "CLOCK RATE DIFFERENCE")},size:46,color:"var(--ink)"});`);
    lines.push(`tl.fromTo(["#g-ca","#g-cb","#g-la","#g-lb","#g-dl"],{opacity:0,y:16},{opacity:1,y:0,stagger:0.08,duration:0.45},at(0));`);
    lines.push(`K.tick(tl,"g-ca",at(${cue.atFrac(0.1)}),Math.max(1.2,D-0.3),4.2);`);
    lines.push(`K.tick(tl,"g-cb",at(${cue.atFrac(0.1)}),Math.max(1.2,D-0.3),2.0);`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `dual clocks ticking at different rates` };
  }

  if (/\borbit|cannon|7\.9|\bsun\b|\bmoon\b|satell|helix|\bring\b/i.test(txt)) {
    lines.push(`K.globe({id:"g-earth",cx:${cx},cy:${cy + 20},r:125});`);
    lines.push(`K.orbit({id:"g-o1",cx:${cx},cy:${cy + 20},rx:290,ry:180,dashed:true,color:"var(--accent2)"});`);
    lines.push(`K.orbit({id:"g-o2",cx:${cx},cy:${cy + 20},rx:215,ry:132,color:"var(--dim)"});`);
    lines.push(`K.label({id:"g-spd",in:"#g-stage",kind:"serif",x:${cx},y:${cy - 235},text:${S(sc.onScreen ?? "v = 7.9 km/s")},size:56,color:"var(--accent)"});`);
    lines.push(`tl.fromTo(["#g-earth","#g-o1","#g-o2","#g-spd"],{opacity:0,scale:0.88},{opacity:1,scale:1,stagger:0.08,duration:0.5},at(0));`);
    lines.push(`K.along(tl,"#g-sat","#g-o1-path",at(${cue.atFrac(0.1)}),Math.max(1.2,D-0.3));`);
    return {
      html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"><circle id="g-sat" cx="0" cy="0" r="14" fill="var(--accent)"/></svg>`,
      js: lines.join("\n"),
      notes: `orbital velocity path around planet`,
    };
  }

  // Spacetime sheet & mass curvature well
  lines.push(`K.grid({id:"g-gr",cx:${cx},horizon:${cy - 210},width:1280,near:1,far:6,lines:14,dip:{x:0,z:3.3,depth:1.35,r:0.95}});`);
  lines.push(`K.globe({id:"g-mass",cx:${cx},cy:${cy - 20},r:92});`);
  lines.push(`K.label({id:"g-hd",in:"#g-stage",kind:"serif",x:${cx},y:${cy - 265},text:${S(sc.onScreen ?? "CURVED SPACE-TIME")},size:54,color:"var(--ink)"});`);
  lines.push(`tl.fromTo("#g-gr",{opacity:0},{opacity:0.9,duration:0.6,ease:"power2.out"},at(0));`);
  lines.push(`tl.fromTo(["#g-mass","#g-hd"],{opacity:0,scale:0.86},{opacity:1,scale:1,stagger:0.12,duration:0.5},at(${cue.atFrac(0.12)}));`);
  lines.push(`tl.to("#g-mass",{y:18,duration:Math.max(1,D*0.45),repeat:1,yoyo:true,ease:"sine.inOut"},at(${cue.atFrac(0.25)}));`);
  return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `warped spacetime sheet + central mass` };
}

function buildCategoryScene(sc: Scene, i: number, words: string[], cat: string, box: StageBox): SynthesizedGraphic {
  const cue = wordCue(words);
  const txt = `${sc.onScreen ?? ""} ${sc.visual.prompt} ${sc.narration}`;
  const cx = box.cx, cy = box.cy;
  const nums = extractNumbers(txt);
  const labels = extractLabels(txt, ["STAGE A", "STAGE B", "STAGE C", "OUTCOME"]);
  const phrase = keyPhrase(sc);
  const lines: string[] = [];

  if (cat === "data-charts" || cat === "finance-maps") {
    const items = [
      { label: labels[0]?.toUpperCase() || "METRIC A", value: nums[0]?.val || 88, color: "var(--accent)" },
      { label: labels[1]?.toUpperCase() || "METRIC B", value: nums[1]?.val || 54, color: "var(--accent2)" },
      { label: labels[2]?.toUpperCase() || "BASELINE", value: nums[2]?.val || 32, color: "var(--dim)" },
    ];
    lines.push(`K.label({id:"g-hd",in:"#g-stage",kind:"serif",x:${cx},y:${box.y0 + 135},text:${S(phrase)},size:54,color:"var(--ink)"});`);
    lines.push(`K.bars({id:"g-bars",x:${box.x0 + 30},y:${box.y0 + 215},w:${box.w - 60},rowH:132,items:${JSON.stringify(items)}});`);
    lines.push(`K.badge({id:"g-kpi",x:${cx},y:${box.y1 - 80},w:360,h:62,text:${S(nums[0] ? `PEAK: ${nums[0].raw}` : "DATA TRACE")}});`);
    lines.push(`tl.fromTo(["#g-hd","#g-kpi"],{opacity:0,y:16},{opacity:1,y:0,duration:0.4},at(0));`);
    lines.push(`tl.fromTo(".g-bars-bar",{scaleX:0},{scaleX:1,stagger:0.16,duration:0.75,ease:"power3.out"},at(${cue.atFrac(0.15)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `ranked telemetry bars` };
  }

  if (cat === "isometric-simulation" || cat === "product-launch") {
    const tiers = ["LAYER 01 · INPUT", "LAYER 02 · ENGINE", "LAYER 03 · OUTPUT"];
    tiers.forEach((t, k) => {
      const y = box.y0 + 185 + k * 210;
      lines.push(`K.isoBox({id:${S(`g-iso${k}`)},x:${cx - 75},y:${y},w:260,d:165,h:88,top:${S(k === 1 ? "var(--accent)" : "var(--accent2)")}});`);
      lines.push(`K.badge({id:${S(`g-ib${k}`)},x:${cx + 210},y:${y + 20},w:270,h:52,text:${S(labels[k] ? labels[k].toUpperCase() : t)},size:22});`);
      lines.push(`tl.fromTo([${S(`#g-iso${k}`)},${S(`#g-ib${k}`)}],{opacity:0,y:24},{opacity:1,y:0,duration:0.45,ease:"back.out(1.2)"},at(${cue.atFrac(0.1 + k * 0.2)}));`);
    });
    lines.push(`K.arrow({id:"g-ar",x1:${cx - 75},y1:${box.y0 + 295},x2:${cx - 75},y2:${box.y0 + 575},color:"var(--accent)",strokeWidth:5});`);
    lines.push(`K.draw(tl,"#g-ar-line",at(${cue.atFrac(0.35)}),0.7);`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `3-tier isometric stack` };
  }

  if (cat === "science-biology" || cat === "science-3d") {
    lines.push(`K.globe({id:"g-core",cx:${cx},cy:${cy},r:105});`);
    lines.push(`K.orbit({id:"g-o1",cx:${cx},cy:${cy},rx:310,ry:165,color:"var(--accent2)",dashed:true});`);
    lines.push(`K.orbit({id:"g-o2",cx:${cx},cy:${cy},rx:210,ry:290,color:"var(--accent)",opacity:0.55});`);
    lines.push(`K.label({id:"g-hd",in:"#g-stage",kind:"serif",x:${cx},y:${box.y0 + 115},text:${S(phrase)},size:52,color:"var(--ink)"});`);
    lines.push(`tl.fromTo(["#g-core","#g-o1","#g-o2","#g-hd"],{opacity:0,scale:0.86},{opacity:1,scale:1,stagger:0.08,duration:0.45},at(0));`);
    lines.push(`K.along(tl,"#g-node","#g-o1-path",at(${cue.atFrac(0.12)}),Math.max(1.2,D-0.3));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"><circle id="g-node" cx="0" cy="0" r="16" fill="var(--accent)"/></svg>`, js: lines.join("\n"), notes: `orbital scientific schematic` };
  }

  if (cat === "stickman-character" || cat === "courses-books") {
    const twoSpeakers = (sc.lines?.length ?? 0) >= 2;
    lines.push(`K.panel({id:"g-card",x:${box.x0 + 30},y:${box.y0 + 95},w:${box.w - 60},h:220,label:${S(`SCENE ${i + 1}`)},title:${S(phrase)}});`);
    if (twoSpeakers) {
      lines.push(`K.stickman({id:"g-s1",x:${cx - 190},y:${cy + 165},scale:1.05,pose:"point",mood:"happy"});`);
      lines.push(`K.stickman({id:"g-s2",x:${cx + 190},y:${cy + 165},scale:1.05,pose:"wave",mood:"alert"});`);
      lines.push(`tl.fromTo(["#g-s1","#g-s2"],{opacity:0,y:24},{opacity:1,y:0,stagger:0.18,duration:0.45},at(${cue.atFrac(0.1)}));`);
    } else {
      lines.push(`K.stickman({id:"g-s1",x:${cx},y:${cy + 165},scale:1.2,pose:"point",mood:"happy"});`);
      lines.push(`tl.fromTo("#g-s1",{opacity:0,y:24},{opacity:1,y:0,duration:0.45},at(${cue.atFrac(0.1)}));`);
    }
    lines.push(`tl.fromTo("#g-card",{opacity:0,y:-16},{opacity:1,y:0,duration:0.4},at(0));`);
    lines.push(`K.pulse(tl,"#g-s1-armR",at(${cue.atFrac(0.4)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `stickman narrative diagram` };
  }

  if (cat === "kinetic-type-motion" || cat === "print-illustration" || cat === "viral-shorts" || cat === "creative-brand") {
    const wList = phrase.split(/\s+/).filter(Boolean).slice(0, 3);
    const heroEls = wList.map((w, k) => `<text id="g-kw${k}" x="${cx}" y="${cy - 80 + k * 118}" text-anchor="middle" class="serif" font-size="96" font-weight="900" fill="${k === 1 ? "var(--accent)" : "var(--ink)"}">${esc(w.toUpperCase())}</text>`).join("");
    lines.push(`K.badge({id:"g-tag",x:${cx},y:${box.y0 + 125},w:340,h:58,text:${S(labels[0]?.toUpperCase() || `BEAT ${i + 1}`)}});`);
    lines.push(`K.panel({id:"g-box",x:${box.x0 + 40},y:${cy + 260},w:${box.w - 80},h:140,label:"KEY TAKEAWAY",rx:16});`);
    lines.push(`tl.fromTo(["#g-tag","#g-box"],{opacity:0,y:16},{opacity:1,y:0,duration:0.4},at(0));`);
    wList.forEach((_, k) => {
      lines.push(`tl.fromTo(${S(`#g-kw${k}`)},{opacity:0,y:34,scale:0.92,svgOrigin:${S(`${cx} ${cy - 80 + k * 118}`)}},{opacity:1,y:0,scale:1,duration:0.45,ease:"expo.out"},at(${cue.atFrac(0.08 + k * 0.16)}));`);
    });
    return {
      html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"><rect id="g-bar" x="${box.x0 + 50}" y="${cy - 185}" width="18" height="390" rx="9" fill="var(--accent)" opacity="0.85"/>${heroEls}</svg>`,
      js: `${lines.join("\n")}\ntl.fromTo("#g-bar",{scaleY:0,transformOrigin:"50% 0%"},{scaleY:1,duration:0.65,ease:"power3.out"},at(0));`,
      notes: `kinetic typography composition`,
    };
  }

  if (cat === "cinematic-documentary" || cat === "news-social" || cat === "documentary") {
    lines.push(`K.panel({id:"g-doc",x:${box.x0 + 32},y:${box.y0 + 100},w:${box.w - 64},h:${Math.min(540, box.h - 190)},label:${S(`EVIDENCE FILE // #${i + 1}`)},title:${S(phrase)}});`);
    lines.push(`K.rubberStamp({id:"g-st",x:${cx + 120},y:${cy + 140},w:260,h:96,text:${S(nums[0] ? nums[0].raw.toUpperCase() : "VERIFIED")},color:"#dc2626",angle:-8});`);
    lines.push(`K.badge({id:"g-lbl",x:${cx - 110},y:${cy + 140},w:240,h:56,text:${S(labels[0]?.toUpperCase() || "SOURCE CHECK")}});`);
    lines.push(`tl.fromTo("#g-doc",{opacity:0,y:20},{opacity:1,y:0,duration:0.45},at(0));`);
    lines.push(`tl.fromTo("#g-lbl",{opacity:0,x:-18},{opacity:1,x:0,duration:0.4},at(${cue.atFrac(0.25)}));`);
    lines.push(`tl.fromTo("#g-st",{scale:1.7,opacity:0,svgOrigin:${S(`${cx + 120} ${cy + 140}`)}},{scale:1,opacity:1,duration:0.35,ease:"power4.out"},at(${cue.atFrac(0.45)}));`);
    return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `editorial dossier evidence card` };
  }

  // Diagrams / Blueprint / Default engineering flow
  lines.push(`K.panel({id:"g-p1",x:${box.x0 + 35},y:${box.y0 + 105},w:${box.w - 70},h:210,label:"SYSTEM INPUT",title:${S(phrase)}});`);
  lines.push(`K.arrow({id:"g-a1",x1:${cx},y1:${box.y0 + 335},x2:${cx},y2:${box.y0 + 445},color:"var(--accent)",strokeWidth:5});`);
  lines.push(`K.panel({id:"g-p2",x:${box.x0 + 35},y:${box.y0 + 465},w:${box.w - 70},h:210,label:"MECHANISM",title:${S(labels[0] ? labels[0].toUpperCase() : "VERIFIED MECHANISM")}});`);
  lines.push(`tl.fromTo(["#g-p1","#g-p2"],{opacity:0,y:18},{opacity:1,y:0,stagger:0.22,duration:0.45,ease:"power2.out"},at(0));`);
  lines.push(`K.draw(tl,"#g-a1-line",at(${cue.atFrac(0.2)}),0.6);`);
  lines.push(`K.pulse(tl,"#g-p2",at(${cue.atFrac(0.65)}));`);
  return { html: `<svg id="g-stage" width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0"></svg>`, js: lines.join("\n"), notes: `engineering flow diagram` };
}

export function synthesizeSceneGraphic(pr: Project, script: Script, sceneId: string): SynthesizedGraphic {
  const i = Math.max(0, script.scenes.findIndex(s => s.id === sceneId));
  const sc = script.scenes[i];
  const words = sc.narration.trim().split(/\s+/).filter(Boolean);
  const dir = loadDirection(pr) ?? styleDirection(pr);
  const cat = pr.style?.catalog?.category ?? "diagrams-process";
  const styleId = pr.style?.id ?? "night-lab";
  const box = safeBox(pr, dir);
  const txt = `${sc.onScreen ?? ""} ${sc.visual.prompt} ${sc.narration}`;

  let core: SynthesizedGraphic;
  // Style-first routing for distinct categories when restyling across catalog,
  // paired with native semantic routing for genre-matched projects (telestrator, pixel-rpg, night-lab).
  if (styleId === "telestrator" || styleId.includes("telestrator") || dir.motif === "match-pitch") {
    core = buildTacticalScene(sc, script, i, words, dir, box);
    return core; // telestrator uses its full-bleed stampCard header
  }
  if ((cat === "retro-screens-tech" || cat === "ai-tech") && (dir.motif === "retro-desk" || styleId === "pixel-rpg" || /gpu|fp16|fp32|rtx|core|secure boot|malware|thermal|throttle|spec|greg|max/i.test(txt))) {
    core = buildRetroTechScene(sc, script, i, words, dir, box);
    return core; // CRT fits strictly inside monitor glass
  }
  if ((cat === "diagrams-process" || cat === "science-3d" || styleId === "night-lab") && /spacetime|space-time|gravity|relativity|rubber sheet|orbit|cannon|7\.9|black hole|horizon|clock|pound-rebka|hafele|nist|atomic|gps|470|curvature|parabola|throw sideways|earth/i.test(txt)) {
    core = buildPhysicsScene(sc, words, box);
  } else {
    core = buildCategoryScene(sc, i, words, cat, box);
  }

  const dec = frameDecorator(cat, styleId, i, script.scenes.length, keyPhrase(sc), box);
  const injectedHtml = core.html.replace("</svg>", `${dec.svg}</svg>`);
  return {
    html: injectedHtml,
    js: `${dec.js}\n${core.js}`,
    notes: `${styleId}: ${core.notes}`,
  };
}
