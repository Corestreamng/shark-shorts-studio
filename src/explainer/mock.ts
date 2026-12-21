/** Deterministic offline stand-in scene used only when the project LLM provider is "mock". */
import type { ExplainerData } from "./generate.ts";

export function mockExplainerHtml(o: {
  styleId: string;
  styleLabel: string;
  topic: string;
  title: string;
  duration: number;
  fps: number;
  palette?: string[];
  data?: ExplainerData;
}): string {
  const pal = (o.palette?.length ? o.palette : ["#0b0f17", "#f5f1e8", "#38bdf8", "#ffd166"]).filter(x => /^#[0-9a-f]{6}$/i.test(x));
  const ground = pal[0] ?? "#0b0f17", ink = pal[1] ?? "#f5f1e8", accent = pal[2] ?? "#38bdf8", accent2 = pal[3] ?? "#ffd166";
  const words = String(o.topic || o.title).trim().split(/\s+/);
  const headline = words.slice(0, 5).join(" ");
  const data = o.data ?? {
    duration: o.duration, fps: o.fps, title: o.title, topic: o.topic,
    captions: [{ start: 0.15, end: Math.max(0.8, o.duration - 0.25), text: headline }],
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(o.title)}</title>
</head>
<body>
<script type="module">
  import { ExplainerStage } from "/core/runtime/stage.js";
  import { TAU, clamp, lerp, Easing } from "/core/runtime/motion.js";

  const FALLBACK_DATA = ${JSON.stringify(data).replace(/<\//g, "<\\/")};
  const DATA = window.__EXPLAINER_DATA__ || FALLBACK_DATA;
  const CAPTIONS = (DATA.captions && DATA.captions.length) ? DATA.captions : FALLBACK_DATA.captions;

  const st = new ExplainerStage({
    id: ${JSON.stringify(o.styleId)},
    title: ${JSON.stringify(o.title)},
    duration: Number(DATA.duration) || ${Number(o.duration)},
    fps: Number(DATA.fps) || ${Number(o.fps)},
    bg: ${JSON.stringify(ground)},
    captions: CAPTIONS,
    events: [],
  });

  const HEADLINE = ${JSON.stringify(headline)};
  const STYLE_LABEL = ${JSON.stringify(o.styleLabel)};

  st.start((t, s) => {
    const ctx = s.ctx;
    const p = clamp(t / Math.max(0.1, s.meta.duration), 0, 1);
    const W = s.W, H = s.H, safe = s.safe;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, ${JSON.stringify(ground)});
    g.addColorStop(1, ${JSON.stringify(accent)});
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Crisp architectural grid + diagonal bands so the mock is visually structured rather than a soft blur.
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= W; x += W / 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += H / 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    for (let i = 0; i < 9; i++) {
      const bx = ((i * 0.17 + p * 0.08) % 1.1 - 0.05) * W;
      ctx.save();
      ctx.translate(bx, H * 0.5);
      ctx.rotate(-0.42);
      ctx.fillRect(-18, -H, 36, H * 2);
      ctx.restore();
    }
    ctx.restore();

    const cx = W * 0.5, cy = s.isPortrait ? H * 0.42 : H * 0.44;
    const r = Math.min(W, H) * (0.18 + 0.04 * Math.sin(p * TAU));
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + t * 0.6;
      const rx = cx + Math.cos(a) * r * 1.9;
      const ry = cy + Math.sin(a) * r * 1.1;
      ctx.beginPath();
      ctx.arc(rx, ry, r * (0.45 + 0.12 * i), 0, TAU);
      ctx.fillStyle = i % 2 ? ${JSON.stringify(accent2)} : ${JSON.stringify(accent)};
      ctx.globalAlpha = 0.16 + 0.05 * i;
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = ${JSON.stringify(ink)};
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 5;
    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1.15 + 0.25 * Easing.easeOutCubic(p) + ring * 0.38), 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = ${JSON.stringify(accent2)};
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU - t * 0.35;
      const rr = r * 2.05;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.62;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * 34, py + Math.sin(a) * 34);
      ctx.lineTo(px + Math.cos(a + 2.5) * 22, py + Math.sin(a + 2.5) * 22);
      ctx.lineTo(px + Math.cos(a - 2.5) * 22, py + Math.sin(a - 2.5) * 22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    s.drawChip(STYLE_LABEL, safe.left + 12, safe.top + 12, {
      size: s.isPortrait ? 24 : 22, bg: "rgba(0,0,0,0.45)", border: ${JSON.stringify(accent)}, color: ${JSON.stringify(ink)},
      alpha: 1, role: "chip",
    });

    const titleSize = s.isPortrait ? 88 : 104;
    s.drawText(HEADLINE, W / 2, cy + r * 0.18, {
      size: titleSize, weight: 900, color: ${JSON.stringify(ink)}, align: "center", baseline: "middle",
      maxWidth: safe.w - 60, alpha: 1, role: "title",
    });
    s.drawCaptions(t, CAPTIONS, { bg: "rgba(10,14,23,0.82)", accent: ${JSON.stringify(accent2)}, color: "#FFFFFF" });
  });
</script>
</body>
</html>
`;
}
function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
