/*
 * Diagram kit — trusted, deterministic building blocks for code-drawn explainer scenes.
 * Each scene gets its own kit bound to the scene id: ids are scoped ("g-earth" -> "s3-g-earth") and selectors too.
 * All drawing is SVG, so it stays crisp at any zoom. Nothing here uses time, randomness or the network.
 */
(function () {
  var NS = "http://www.w3.org/2000/svg";
  var C = { ink: "var(--ink)", accent: "var(--accent)", accent2: "var(--accent2)", dim: "var(--dim)", grid: "var(--grid)", faint: "var(--faint)" };
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(e);
    return e;
  }
  function f2(n) { return Math.round(n * 100) / 100; }

  window.makeKit = function (sid) {
    var root = document.getElementById("gfx-" + sid);
    var compRoot = document.getElementById("root");
    var compW = Number((compRoot && compRoot.getAttribute("data-width")) || 1080) || 1080;
    var compH = Number((compRoot && compRoot.getAttribute("data-height")) || 1920) || 1920;
    function sid_(id) { return id ? (id.indexOf("g-") === 0 ? sid + "-" + id : id) : undefined; }
    function sel(q) { return String(q).replace(/#g-/g, "#" + sid + "-g-").replace(/(^|[\s,>+~])\.g-/g, "$1#gfx-" + sid + " .g-"); }
    var svgs = root.querySelectorAll("svg");
    for (var si = 0; si < svgs.length; si++) {
      var sv = svgs[si];
      if (!sv.hasAttribute("data-kit-stage") && !sv.hasAttribute("data-kit-bg")) {
        if (!sv.style.position) { sv.style.position = "absolute"; sv.style.left = "0"; sv.style.top = "0"; }
      }
    }
    function bgStage() {
      var b = root.querySelector("svg[data-kit-bg]");
      if (!b) { b = el("svg", { width: compW, height: compH, viewBox: "0 0 " + compW + " " + compH, "data-kit-bg": "1", style: "position:absolute;inset:0;overflow:visible" }); root.insertBefore(b, root.firstChild); }
      return b;
    }
    function stage() {
      var s = root.querySelector("svg[data-kit-stage]");
      if (!s) {
        s = el("svg", { width: compW, height: compH, viewBox: "0 0 " + compW + " " + compH, "data-kit-stage": "1", style: "position:absolute;inset:0;overflow:visible" });
        var bg = root.querySelector("svg[data-kit-bg]");
        if (bg && bg.nextSibling) root.insertBefore(s, bg.nextSibling);
        else root.insertBefore(s, root.firstChild);
      }
      return s;
    }
    function parentOf(o) {
      if (o && o.in === "__bg__") return bgStage();
      return o && o.in ? root.querySelector(sel(o.in)) || stage() : stage();
    }
    function group(o, isBg) {
      var opts = o || {};
      var parent = isBg && !opts.in ? bgStage() : parentOf(opts);
      return el("g", { id: sid_(opts.id), class: opts.cls }, parent);
    }

    var K = {
      C: C,
      /** Text label. kind "mono" (small caps label) or "serif" (value/heading). */
      label: function (o) {
        var t = el("text", { id: sid_(o.id), x: o.x, y: o.y, "text-anchor": o.anchor || "middle", class: (o.kind || "mono") === "mono" ? "mono" : "serif",
          "font-size": o.size || (o.kind === "serif" ? 56 : 28), fill: o.color || (o.kind === "serif" ? C.ink : C.dim),
          "letter-spacing": (o.kind || "mono") === "mono" ? 3 : 0, "font-weight": o.weight || 400 }, parentOf(o));
        t.textContent = (o.kind || "mono") === "mono" ? String(o.text).toUpperCase() : String(o.text);
        return t;
      },
      /** Perspective floor grid (space-time sheet). dip: {x,z,depth,r} in grid units pulls the sheet down like a mass on a rubber sheet. */
      grid: function (o) {
        var g = group(o);
        var cx = o.cx || 540, hy = o.horizon || 700, w = o.width || 1400, near = o.near || 1.0, far = o.far || 6, n = o.lines || 16, f = o.focal || 520, camH = o.camH || 1.6;
        var dip = o.dip, sw = o.strokeWidth || 1.4;
        function P(u, v) { // u in [-1,1] across, v in [0,1] near->far
          var X = u * (w / 2) / 160, Z = near + v * (far - near), Y = 0;
          if (dip) { var dx = X - (dip.x || 0), dz = Z - (dip.z || (near + far) / 2); Y = -dip.depth * Math.exp(-(dx * dx + dz * dz) / (2 * dip.r * dip.r)); }
          return [cx + X * f / Z, hy + (camH - Y) * f / Z];
        }
        function path(pts) { return "M" + pts.map(function (p) { return f2(p[0]) + " " + f2(p[1]); }).join(" L"); }
        for (var i = 0; i <= n; i++) {
          var u = -1 + 2 * i / n, a = [], b = [];
          for (var k = 0; k <= 48; k++) { a.push(P(u, k / 48)); b.push(P(-1 + 2 * k / 48, i / n)); }
          el("path", { d: path(a), fill: "none", stroke: o.color || C.grid, "stroke-width": sw, class: "g-gl" }, g);
          el("path", { d: path(b), fill: "none", stroke: o.color || C.grid, "stroke-width": sw, class: "g-gl" }, g);
        }
        g.__P = P;
        return g;
      },
      /** Screen position of a grid point (for placing objects on the sheet). */
      on: function (gridId, u, v) { var g = root.querySelector(sel("#" + gridId)); return g && g.__P ? g.__P(u, v) : [540, 1000]; },
      /** Stylised Earth-like globe (no real map): ocean, faint graticule, rim light. */
      globe: function (o) {
        var g = group(o), r = o.r || 120, cx = o.cx || 540, cy = o.cy || 1000, gid = sid_((o.id || "g-globe") + "-grad");
        var defs = el("defs", {}, g), rg = el("radialGradient", { id: gid, cx: "38%", cy: "32%", r: "75%" }, defs);
        el("stop", { offset: "0%", "stop-color": o.light || "#3f78a8" }, rg); el("stop", { offset: "70%", "stop-color": o.mid || "#183a5a" }, rg); el("stop", { offset: "100%", "stop-color": o.dark || "#0a1522" }, rg);
        el("circle", { cx: cx, cy: cy, r: r * 1.25, fill: o.glow || "#7fd0e0", opacity: 0.08 }, g);
        el("circle", { cx: cx, cy: cy, r: r, fill: "url(#" + gid + ")", stroke: "#5d8fb5", "stroke-width": 2 }, g);
        for (var k = 1; k < 6; k++) { var lat = -Math.PI / 2 + k * Math.PI / 6; el("ellipse", { cx: cx, cy: cy + r * Math.sin(lat), rx: r * Math.cos(lat), ry: r * Math.cos(lat) * 0.18, fill: "none", stroke: "#9cc4e0", "stroke-opacity": 0.18, "stroke-width": 1.2 }, g); }
        for (var m = 0; m < 6; m++) el("ellipse", { cx: cx, cy: cy, rx: Math.abs(r * Math.cos(m * Math.PI / 6)), ry: r, fill: "none", stroke: "#9cc4e0", "stroke-opacity": 0.14, "stroke-width": 1.2 }, g);
        return g;
      },
      /** Analogue clock. Hands: <id>-hr and <id>-min. Animate with K.tick. */
      clock: function (o) {
        var g = group(o), r = o.r || 70, cx = o.cx || 540, cy = o.cy || 900, id = o.id || "g-clock";
        el("circle", { cx: cx, cy: cy, r: r, fill: o.face || "#ece6d8", stroke: o.rim || "#b9a57a", "stroke-width": Math.max(3, r * 0.07) }, g);
        for (var k = 0; k < 12; k++) { var a = k * Math.PI / 6; el("line", { x1: cx + Math.sin(a) * r * 0.78, y1: cy - Math.cos(a) * r * 0.78, x2: cx + Math.sin(a) * r * 0.9, y2: cy - Math.cos(a) * r * 0.9, stroke: "#2b2b2b", "stroke-width": k % 3 ? 2 : 4, "stroke-linecap": "round" }, g); }
        el("line", { id: sid_(id + "-hr"), x1: cx, y1: cy, x2: cx, y2: cy - r * 0.5, stroke: "#1d1d1d", "stroke-width": Math.max(4, r * 0.08), "stroke-linecap": "round", "data-cx": cx, "data-cy": cy }, g);
        el("line", { id: sid_(id + "-min"), x1: cx, y1: cy, x2: cx, y2: cy - r * 0.74, stroke: "#1d1d1d", "stroke-width": Math.max(3, r * 0.05), "stroke-linecap": "round", "data-cx": cx, "data-cy": cy }, g);
        el("circle", { cx: cx, cy: cy, r: Math.max(4, r * 0.06), fill: o.pin || "#c0392b" }, g);
        return g;
      },
      /** Turn a clock's minute hand `turns` times (hour hand follows) between at and at+dur. */
      tick: function (tl, id, at, dur, turns) {
        var h = root.querySelector(sel("#" + id + "-min")), hr = root.querySelector(sel("#" + id + "-hr"));
        if (!h) return;
        var o = h.getAttribute("data-cx") + " " + h.getAttribute("data-cy");
        tl.to(h, { rotation: 360 * (turns || 1), svgOrigin: o, duration: dur, ease: "none" }, at);
        if (hr) tl.to(hr, { rotation: 30 * (turns || 1), svgOrigin: o, duration: dur, ease: "none" }, at);
      },
      /** Chart with axes, ticks and a curve y=f(x). Returns the curve; use K.draw on "#<id>-curve". */
      plot: function (o) {
        var g = group(o), x = o.x || 160, y = o.y || 700, w = o.w || 760, h = o.h || 520, xr = o.xr || [0, 1], yr = o.yr || [0, 1], id = o.id || "g-plot";
        function X(v) { return x + (v - xr[0]) / (xr[1] - xr[0]) * w; } function Y(v) { return y + h - (v - yr[0]) / (yr[1] - yr[0]) * h; }
        el("path", { id: sid_(id + "-axes"), d: "M" + x + " " + y + " L" + x + " " + (y + h) + " L" + (x + w) + " " + (y + h), fill: "none", stroke: C.dim, "stroke-width": 2 }, g);
        (o.xticks || []).forEach(function (t) { el("line", { x1: X(t), y1: y + h, x2: X(t), y2: y + h + 10, stroke: C.dim, "stroke-width": 2 }, g); K.label({ in: "#" + id, x: X(t), y: y + h + 46, text: String(t), size: 28 }); });
        (o.yticks || []).forEach(function (t) { el("line", { x1: x - 10, y1: Y(t), x2: x, y2: Y(t), stroke: C.dim, "stroke-width": 2 }, g); el("line", { x1: x, y1: Y(t), x2: x + w, y2: Y(t), stroke: C.faint, "stroke-width": 1 }, g); K.label({ in: "#" + id, x: x - 18, y: Y(t) + 9, text: String(t), size: 28, anchor: "end" }); });
        if (o.xlabel) K.label({ in: "#" + id, x: x + w, y: y + h + 92, text: o.xlabel, anchor: "end" });
        if (o.ylabel) K.label({ in: "#" + id, x: x, y: y - 24, text: o.ylabel, anchor: "start" });
        var pts = [];
        if (o.f) for (var k = 0; k <= 160; k++) { var xv = xr[0] + (xr[1] - xr[0]) * k / 160, yv = o.f(xv); if (isFinite(yv)) pts.push(f2(X(xv)) + " " + f2(Y(Math.max(yr[0], Math.min(yr[1], yv))))); }
        if (o.points) pts = o.points.map(function (p) { return f2(X(p[0])) + " " + f2(Y(p[1])); });
        if (pts.length) el("path", { id: sid_(id + "-curve"), d: "M" + pts.join(" L"), fill: "none", stroke: o.color || C.accent, "stroke-width": o.strokeWidth || 4, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
        g.__X = X; g.__Y = Y;
        return g;
      },
      /** Map data coordinates of a plot to the screen. */
      at: function (plotId, xv, yv) { var g = root.querySelector(sel("#" + plotId)); return g && g.__X ? [g.__X(xv), g.__Y(yv)] : [0, 0]; },
      arrow: function (o) {
        var g = group(o), c = o.color || C.ink, sw = o.strokeWidth || 3, a = Math.atan2(o.y2 - o.y1, o.x2 - o.x1), L = o.head || 18;
        el("path", { id: sid_((o.id || "g-arrow") + "-line"), d: o.d || ("M" + o.x1 + " " + o.y1 + " L" + o.x2 + " " + o.y2), fill: "none", stroke: c, "stroke-width": sw, "stroke-linecap": "round" }, g);
        el("path", { id: sid_((o.id || "g-arrow") + "-head"), d: "M" + f2(o.x2 - L * Math.cos(a - 0.45)) + " " + f2(o.y2 - L * Math.sin(a - 0.45)) + " L" + o.x2 + " " + o.y2 + " L" + f2(o.x2 - L * Math.cos(a + 0.45)) + " " + f2(o.y2 - L * Math.sin(a + 0.45)), fill: "none", stroke: c, "stroke-width": sw, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
        return g;
      },
      /** Ellipse path (an orbit). Move things along it with K.along. */
      orbit: function (o) {
        var g = group(o), cx = o.cx || 540, cy = o.cy || 1000, rx = o.rx || 300, ry = o.ry || 300;
        el("path", { id: sid_((o.id || "g-orbit") + "-path"), d: "M" + (cx + rx) + " " + cy + " A" + rx + " " + ry + " 0 1 1 " + (cx - rx) + " " + cy + " A" + rx + " " + ry + " 0 1 1 " + (cx + rx) + " " + cy, fill: "none", stroke: o.color || C.accent2, "stroke-width": o.strokeWidth || 2, "stroke-dasharray": o.dashed ? "8 10" : null, opacity: o.opacity || 0.8 }, g);
        return g;
      },
      /** Move an element along a path (centre on the path) between at and at+dur. */
      along: function (tl, what, pathSel, at, dur, o) {
        o = o || {};
        tl.to(sel(what), { motionPath: { path: sel(pathSel), align: sel(pathSel), alignOrigin: [0.5, 0.5], start: o.start || 0, end: o.end === undefined ? 1 : o.end }, duration: dur, ease: o.ease || "none" }, at);
      },
      /** Draw a stroke on (paths, lines, circles). */
      draw: function (tl, what, at, dur, ease) {
        var els = root.querySelectorAll(sel(what));
        for (var i = 0; i < els.length; i++) {
          var e = els[i], L = e.getTotalLength ? e.getTotalLength() : 2000;
          tl.fromTo(e, { strokeDasharray: L + " " + L, strokeDashoffset: L, opacity: 1 }, { strokeDashoffset: 0, duration: dur || 0.8, ease: ease || "power2.inOut" }, at);
        }
      },
      /** Count a number up/down inside an element. */
      count: function (tl, what, from, to, at, dur, o) {
        o = o || {};
        var e = root.querySelector(sel(what)), p = { v: from };
        if (!e) return;
        var fmt = function (v) { return (o.prefix || "") + v.toFixed(o.digits || 0).replace(/\B(?=(\d{3})+(?!\d))/g, o.sep === undefined ? "," : o.sep) + (o.suffix || ""); };
        tl.set(e, { textContent: fmt(from) }, at);
        tl.to(p, { v: to, duration: dur || 1, ease: o.ease || "power2.out", onUpdate: function () { e.textContent = fmt(p.v); } }, at);
      },
      /** Fade+rise in. */
      show: function (tl, what, at, o) { o = o || {}; tl.fromTo(sel(what), { opacity: 0, y: o.y === undefined ? 18 : o.y, scale: o.scale || 1, transformOrigin: "50% 50%" }, { opacity: 1, y: 0, scale: 1, duration: o.dur || 0.5, ease: o.ease || "power3.out", stagger: o.stagger || 0 }, at); },
      hide: function (tl, what, at, o) { o = o || {}; tl.to(sel(what), { opacity: 0, duration: o.dur || 0.3, ease: "power2.in" }, at); },
      /** Briefly emphasise (amber pulse). */
      pulse: function (tl, what, at) { tl.fromTo(sel(what), { scale: 1, transformOrigin: "50% 50%" }, { scale: 1.12, duration: 0.25, yoyo: true, repeat: 1, ease: "sine.inOut" }, at); },
      /** Rounded UI card / box with optional header label. */
      panel: function (o) {
        var g = group(o), x = o.x || 160, y = o.y || 700, w = o.w || 760, h = o.h || 420, rx = o.rx === undefined ? 24 : o.rx;
        el("rect", { id: sid_((o.id || "g-panel") + "-bg"), x: x, y: y, width: w, height: h, rx: rx, fill: o.fill || C.faint, stroke: o.stroke || C.grid, "stroke-width": o.sw || 3 }, g);
        if (o.label) K.label({ in: "#" + (o.id || "g-panel"), x: x + 36, y: y + 48, text: o.label, anchor: "start", size: 28, color: o.labelColor || C.dim });
        if (o.title) K.label({ in: "#" + (o.id || "g-panel"), kind: "serif", x: x + 36, y: y + 106, text: o.title, anchor: "start", size: 46, weight: 700, color: o.titleColor || C.ink });
        return g;
      },
      /** Pill badge with centered uppercase label. */
      badge: function (o) {
        var g = group(o), x = o.x || 540, y = o.y || 620, w = o.w || 260, h = o.h || 54;
        el("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: h / 2, fill: o.bg || C.accent, opacity: o.opacity === undefined ? 0.2 : o.opacity }, g);
        K.label({ in: "#" + (o.id || "g-badge"), x: x, y: y + 10, text: o.text || "", size: o.size || 28, color: o.color || C.accent });
        return g;
      },
      /** Articulated SVG stick figure for code-drawn story & explainer scenes. Parts: -head, -torso, -armL, -armR, -legL, -legR. */
      stickman: function (o) {
        var g = group(o), id = o.id || "g-stick", cx = o.x || 540, cy = o.y || 1050, s = o.scale || 1;
        var col = o.color || C.ink, acc = o.accent || C.accent, sw = (o.sw || 11) * s, fill = o.fillHead || "none";
        var inner = el("g", { transform: "translate(" + cx + " " + cy + ") scale(" + s + ")" }, g);
        el("circle", { id: sid_(id + "-head"), cx: 0, cy: -135, r: 44, fill: fill, stroke: col, "stroke-width": sw / s }, inner);
        if (o.mood === "happy" || o.mood === "grin") {
          el("path", { d: "M-16 -125 Q0 -110 16 -125", fill: "none", stroke: acc, "stroke-width": 5, "stroke-linecap": "round" }, inner);
        } else if (o.mood === "shock" || o.mood === "alert") {
          el("circle", { cx: 0, cy: -120, r: 9, fill: acc }, inner);
        }
        el("circle", { cx: -14, cy: -144, r: 4.5, fill: col }, inner);
        el("circle", { cx: 14, cy: -144, r: 4.5, fill: col }, inner);
        el("line", { id: sid_(id + "-torso"), x1: 0, y1: -90, x2: 0, y2: 35, stroke: col, "stroke-width": sw / s, "stroke-linecap": "round" }, inner);
        var armR = o.pose === "point" ? "M0 -65 L95 -105" : o.pose === "wave" ? "M0 -65 L75 -135" : "M0 -65 L68 5";
        el("path", { id: sid_(id + "-armL"), d: "M0 -65 L-68 10", fill: "none", stroke: col, "stroke-width": sw / s, "stroke-linecap": "round" }, inner);
        el("path", { id: sid_(id + "-armR"), d: armR, fill: "none", stroke: acc, "stroke-width": sw / s, "stroke-linecap": "round" }, inner);
        el("path", { id: sid_(id + "-legL"), d: "M0 35 L-52 150", fill: "none", stroke: col, "stroke-width": sw / s, "stroke-linecap": "round" }, inner);
        el("path", { id: sid_(id + "-legR"), d: "M0 35 L52 150", fill: "none", stroke: col, "stroke-width": sw / s, "stroke-linecap": "round" }, inner);
        return g;
      },
      /** Isometric 3D box centred horizontally at (x, y) with width w, depth d, height h. */
      isoBox: function (o) {
        var g = group(o), x = o.x || 540, y = o.y || 900, w = o.w || 180, d = o.d || 120, h = o.h || 90;
        var dx = w * 0.5, dy = d * 0.28, st = o.stroke || C.ink, sw = o.sw || 3;
        var top = "M" + x + " " + (y - dy * 2) + " L" + (x + dx) + " " + (y - dy) + " L" + x + " " + y + " L" + (x - dx) + " " + (y - dy) + " Z";
        var left = "M" + (x - dx) + " " + (y - dy) + " L" + x + " " + y + " L" + x + " " + (y + h) + " L" + (x - dx) + " " + (y - dy + h) + " Z";
        var right = "M" + x + " " + y + " L" + (x + dx) + " " + (y - dy) + " L" + (x + dx) + " " + (y - dy + h) + " L" + x + " " + (y + h) + " Z";
        el("path", { d: top, fill: o.top || C.accent, opacity: o.topOpacity === undefined ? 0.28 : o.topOpacity, stroke: st, "stroke-width": sw, "stroke-linejoin": "round" }, g);
        el("path", { d: left, fill: o.left || C.faint, stroke: st, "stroke-width": sw, "stroke-linejoin": "round" }, g);
        el("path", { d: right, fill: o.right || C.grid, stroke: st, "stroke-width": sw, "stroke-linejoin": "round" }, g);
        return g;
      },
      /** Dial gauge with #<id>-needle rotatable around (cx, cy). Set zones:true for green/yellow/red arc segments. */
      gauge: function (o) {
        var g = group(o), id = o.id || "g-gauge", cx = o.cx || 540, cy = o.cy || 900, r = o.r || 110;
        if (o.zones) {
          el("path", { d: "M" + f2(cx - r) + " " + cy + " A" + r + " " + r + " 0 0 1 " + (cx + r) + " " + cy + " L" + (cx + r) + " " + cy + " Z", fill: o.bg || "#151d28", stroke: o.rim || "#64748b", "stroke-width": 4 }, g);
          var zcols = ["#22c55e", "#eab308", "#ef4444"];
          for (var zi = 0; zi < 3; zi++) {
            var a1 = Math.PI + zi * Math.PI / 3, a2 = Math.PI + (zi + 1) * Math.PI / 3;
            var rr = r * 0.82;
            el("path", { d: "M" + f2(cx + rr * Math.cos(a1)) + " " + f2(cy + rr * Math.sin(a1)) + " A" + f2(rr) + " " + f2(rr) + " 0 0 1 " + f2(cx + rr * Math.cos(a2)) + " " + f2(cy + rr * Math.sin(a2)), fill: "none", stroke: zcols[zi], "stroke-width": Math.max(10, r * 0.11) }, g);
          }
          for (var tk = 0; tk <= 6; tk++) {
            var ta = Math.PI + tk * Math.PI / 6;
            el("line", { x1: f2(cx + r * 0.65 * Math.cos(ta)), y1: f2(cy + r * 0.65 * Math.sin(ta)), x2: f2(cx + r * 0.89 * Math.cos(ta)), y2: f2(cy + r * 0.89 * Math.sin(ta)), stroke: "#e2e8f0", "stroke-width": 3 }, g);
          }
          el("line", { id: sid_(id + "-needle"), x1: cx, y1: cy, x2: cx, y2: cy - r * 0.72, stroke: o.needle || "#ef4444", "stroke-width": 7, "stroke-linecap": "round", "data-cx": cx, "data-cy": cy }, g);
          el("circle", { cx: cx, cy: cy, r: 12, fill: "#94a3b8", stroke: "#0f172a", "stroke-width": 3 }, g);
          if (o.valueText) {
            var vw = Math.max(112, String(o.valueText).length * 16 + 32);
            el("rect", { x: cx - vw / 2, y: cy + 18, width: vw, height: 38, rx: 6, fill: "#0b111a", stroke: "#475569", "stroke-width": 2 }, g);
            K.label({ in: "#" + id, x: cx, y: cy + 46, text: o.valueText, size: 24, color: "#f8fafc", weight: 700 });
          }
          if (o.label) K.label({ in: "#" + id, x: cx, y: cy + (o.valueText ? 86 : 44), text: o.label, size: 24, color: o.labelColor || "#f8fafc" });
          return g;
        }
        el("circle", { cx: cx, cy: cy, r: r, fill: o.bg || C.faint, stroke: o.rim || C.dim, "stroke-width": 5 }, g);
        el("path", { d: "M" + f2(cx - r * 0.72) + " " + f2(cy + r * 0.42) + " A" + f2(r * 0.82) + " " + f2(r * 0.82) + " 0 1 1 " + f2(cx + r * 0.72) + " " + f2(cy + r * 0.42), fill: "none", stroke: o.color || C.accent2, "stroke-width": 10, "stroke-linecap": "round" }, g);
        el("line", { id: sid_(id + "-needle"), x1: cx, y1: cy, x2: cx, y2: cy - r * 0.68, stroke: o.needle || C.accent, "stroke-width": 7, "stroke-linecap": "round", "data-cx": cx, "data-cy": cy }, g);
        el("circle", { cx: cx, cy: cy, r: 12, fill: C.ink }, g);
        if (o.label) K.label({ in: "#" + id, x: cx, y: cy + r * 0.62, text: o.label, size: 28, color: C.dim });
        return g;
      },
      /** Multi-axis radar/spider chart; polygon id is #<id>-poly. */
      radar: function (o) {
        var g = group(o), id = o.id || "g-radar", cx = o.cx || 540, cy = o.cy || 920, r = o.r || 260;
        var axes = o.axes || ["SPEED", "COST", "SCALE", "TRUST", "CRAFT"], vals = o.values || [0.85, 0.7, 0.9, 0.8, 0.95], n = axes.length;
        for (var ring = 1; ring <= 3; ring++) {
          var rr = r * ring / 3, pts = [];
          for (var i = 0; i < n; i++) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; pts.push(f2(cx + rr * Math.cos(a)) + " " + f2(cy + rr * Math.sin(a))); }
          el("polygon", { points: pts.join(","), fill: "none", stroke: C.grid, "stroke-width": 2 }, g);
        }
        var dpts = [];
        for (var i = 0; i < n; i++) {
          var a = -Math.PI / 2 + i * 2 * Math.PI / n, vx = cx + r * vals[i] * Math.cos(a), vy = cy + r * vals[i] * Math.sin(a);
          el("line", { x1: cx, y1: cy, x2: f2(cx + r * Math.cos(a)), y2: f2(cy + r * Math.sin(a)), stroke: C.grid, "stroke-width": 2 }, g);
          dpts.push(f2(vx) + " " + f2(vy));
          K.label({ in: "#" + id, x: cx + (r + 48) * Math.cos(a), y: cy + (r + 48) * Math.sin(a) + 8, text: axes[i], size: 28, color: C.dim });
        }
        el("polygon", { id: sid_(id + "-poly"), points: dpts.join(","), fill: o.color || C.accent, "fill-opacity": 0.25, stroke: o.color || C.accent, "stroke-width": 6, "stroke-linejoin": "round", style: "transform-box:fill-box;transform-origin:50% 50%" }, g);
        return g;
      },
      /** Horizontal bar chart; bars share class .<id>-bar. */
      bars: function (o) {
        var g = group(o), id = o.id || "g-bars", x = o.x || 160, y = o.y || 700, w = o.w || 760, items = o.items || [];
        var maxV = Math.max.apply(null, items.map(function (it) { return it.value || 1; }).concat([1])), rowH = o.rowH || 110;
        items.forEach(function (it, idx) {
          var ry = y + idx * rowH, bw = Math.max(40, (it.value / maxV) * w);
          K.label({ in: "#" + id, x: x, y: ry + 26, text: it.label, anchor: "start", size: 28, color: C.dim });
          el("rect", { x: x, y: ry + 40, width: w, height: 42, rx: 8, fill: C.grid, opacity: 0.45 }, g);
          el("rect", { class: sid_(id + "-bar"), x: x, y: ry + 40, width: bw, height: 42, rx: 8, fill: it.color || (idx === 0 ? C.accent : C.accent2), style: "transform-box:fill-box;transform-origin:0 50%" }, g);
        });
        return g;
      },
      /** Bilayer biological membrane strip at (x, y) with width w. */
      membrane: function (o) {
        var g = group(o), x = o.x || 150, y = o.y || 920, w = o.w || 780, n = o.count || 16, step = w / n;
        for (var i = 0; i < n; i++) {
          var cx = x + step * (i + 0.5);
          el("line", { x1: cx - 4, y1: y - 42, x2: cx - 4, y2: y + 42, stroke: C.dim, "stroke-width": 3, opacity: 0.65 }, g);
          el("line", { x1: cx + 4, y1: y - 42, x2: cx + 4, y2: y + 42, stroke: C.dim, "stroke-width": 3, opacity: 0.65 }, g);
          el("circle", { cx: cx, cy: y - 52, r: 14, fill: o.color || C.accent2 }, g);
          el("circle", { cx: cx, cy: y + 52, r: 14, fill: o.color || C.accent2 }, g);
        }
        return g;
      },
      /** Perforated postage-stamp scalloped paper card with soft drop shadow. */
      stampCard: function (o) {
        var g = group(o), x = o.x || 160, y = o.y || 240, w = o.w || 760, h = o.h || 220, fill = o.fill || "#faf7f0";
        var step = o.tooth || 18, amp = o.amp || 7, d = ["M" + x + " " + y];
        for (var tx = x; tx < x + w - 1; tx += step) { var nx = Math.min(x + w, tx + step); d.push("Q" + f2((tx + nx) / 2) + " " + (y - amp) + " " + nx + " " + y); }
        for (var ty = y; ty < y + h - 1; ty += step) { var ny = Math.min(y + h, ty + step); d.push("Q" + (x + w + amp) + " " + f2((ty + ny) / 2) + " " + (x + w) + " " + ny); }
        for (var bx = x + w; bx > x + 1; bx -= step) { var px = Math.max(x, bx - step); d.push("Q" + f2((bx + px) / 2) + " " + (y + h + amp) + " " + px + " " + (y + h)); }
        for (var ly = y + h; ly > y + 1; ly -= step) { var py = Math.max(y, ly - step); d.push("Q" + (x - amp) + " " + f2((ly + py) / 2) + " " + x + " " + py); }
        var pstr = d.join(" ") + " Z";
        el("path", { d: pstr, transform: "translate(4 9)", fill: "#0b1524", opacity: 0.28 }, g);
        el("path", { d: pstr, fill: fill, stroke: "#d9d3c5", "stroke-width": 2 }, g);
        if (o.kicker) K.label({ in: "#" + (o.id || "g-stamp"), x: x + w / 2, y: y + 48, text: o.kicker, size: 28, color: "#14213d", weight: 800 });
        if (o.title) K.label({ in: "#" + (o.id || "g-stamp"), kind: "serif", x: x + w / 2, y: y + h * 0.62, text: o.title, size: o.titleSize || 62, color: o.titleColor || "#14213d", weight: 900 });
        if (o.leftTag) K.label({ in: "#" + (o.id || "g-stamp"), x: x + 36, y: y + h - 22, anchor: "start", text: o.leftTag, size: 26, color: "#2e2560", weight: 800 });
        if (o.rightTag) K.label({ in: "#" + (o.id || "g-stamp"), x: x + w - 36, y: y + h - 22, anchor: "end", text: o.rightTag, size: 26, color: "#b91c1c", weight: 800 });
        if (o.clock) {
          var cx = x + w + 24;
          el("rect", { x: cx, y: y + h / 2 - 28, width: 128, height: 56, rx: 4, fill: "#14213d" }, g);
          K.label({ in: "#" + (o.id || "g-stamp"), x: cx + 64, y: y + h / 2 + 10, text: o.clock, size: 28, color: "#ffffff", weight: 800 });
        }
        return g;
      },
      /** Tactical cutout token: scalloped "stamp" badge or circular double-ring "badge" with cast shadow & optional target halo. */
      token: function (o) {
        var g = group(o), cx = o.x || 540, cy = o.y || 900, r = o.r || 30;
        el("ellipse", { cx: cx + 4, cy: cy + r * 0.72, rx: r * 0.88, ry: r * 0.34, fill: "#07101c", opacity: 0.42 }, g);
        if (o.target) el("circle", { cx: cx, cy: cy, r: r + 13, fill: "rgba(250,204,21,0.18)", stroke: "#fde047", "stroke-width": 5 }, g);
        if (o.kind === "stamp") {
          var x = cx - r, y = cy - r, s = r * 2, st = 10, a = 4, p = ["M" + x + " " + y];
          for (var i = 0; i < s; i += st) p.push("Q" + f2(x + i + st / 2) + " " + (y - a) + " " + Math.min(x + s, x + i + st) + " " + y);
          for (var j = 0; j < s; j += st) p.push("Q" + (x + s + a) + " " + f2(y + j + st / 2) + " " + (x + s) + " " + Math.min(y + s, y + j + st));
          for (var k = s; k > 0; k -= st) p.push("Q" + f2(x + k - st / 2) + " " + (y + s + a) + " " + Math.max(x, x + k - st) + " " + (y + s));
          for (var m = s; m > 0; m -= st) p.push("Q" + (x - a) + " " + f2(y + m - st / 2) + " " + x + " " + Math.max(y, y + m - st));
          el("path", { d: p.join(" ") + " Z", fill: "#faf7f0" }, g);
          el("rect", { x: cx - r + 5, y: cy - r + 5, width: s - 10, height: s - 10, rx: 3, fill: o.color || "#5b4b8a" }, g);
        } else {
          el("circle", { cx: cx, cy: cy, r: r, fill: "#faf7f0", stroke: "#14213d", "stroke-width": 3 }, g);
          el("circle", { cx: cx, cy: cy, r: r - 6, fill: o.color || "#b91c1c" }, g);
        }
        if (o.num !== undefined) K.label({ in: "#" + (o.id || "g-tok"), x: cx, y: cy + 9, text: String(o.num), size: Math.round(r * 0.85), color: "#ffffff", weight: 800 });
        if (o.name) {
          var nw = Math.max(120, String(o.name).length * 16 + 26);
          el("rect", { x: cx - nw / 2, y: cy - r - 48, width: nw, height: 36, rx: 4, fill: o.color || "#b91c1c", stroke: "#faf7f0", "stroke-width": 2 }, g);
          K.label({ in: "#" + (o.id || "g-tok"), x: cx, y: cy - r - 23, text: o.name, size: 20, color: "#ffffff", weight: 800 });
        }
        return g;
      },
      /** Perspective or overhead striped tactical sports pitch with horizon wireframe goal net. */
      pitch: function (o) {
        var g = group(o, true), hy = o.yHorizon || 624, turf = o.scheme === "turf";
        var c1 = turf ? "#2d4c23" : "#183354", c2 = turf ? "#375a2b" : "#1e3d62";
        el("rect", { x: 0, y: hy, width: 1080, height: 1920 - hy, fill: c1 }, g);
        for (var s = 0; s < 12; s++) if (s % 2 === 1) el("rect", { x: 0, y: hy + s * 108, width: 1080, height: 108, fill: c2 }, g);
        // White scalloped paper horizon lip cleanly capping the pitch edge
        var sc = ["M0 " + (hy - 18) + " L1080 " + (hy - 18) + " L1080 " + hy];
        for (var sx = 1080; sx > 0; sx -= 28) sc.push("Q" + f2(sx - 14) + " " + (hy + 12) + " " + Math.max(0, sx - 28) + " " + hy);
        el("path", { d: sc.join(" ") + " Z", fill: "#faf7f0" }, g);
        // White lines (optional slight perspective taper)
        var t = o.perspective ? 70 : 0;
        el("path", { d: "M" + t + " " + (hy + 22) + " L" + (1080 - t) + " " + (hy + 22), stroke: "#f8fafc", "stroke-width": 5 }, g);
        el("path", { d: "M" + (130 + t * 0.6) + " " + (hy + 22) + " L70 " + (hy + 410) + " L1010 " + (hy + 410) + " L" + (950 - t * 0.6) + " " + (hy + 22), fill: "none", stroke: "#f8fafc", "stroke-width": 5 }, g);
        el("rect", { x: 330, y: hy + 22, width: 420, height: 145, fill: "none", stroke: "#f8fafc", "stroke-width": 5 }, g);
        el("circle", { cx: 540, cy: hy + 280, r: 7, fill: "#f8fafc" }, g);
        el("path", { d: "M370 " + (hy + 410) + " A185 110 0 0 0 710 " + (hy + 410), fill: "none", stroke: "#f8fafc", "stroke-width": 5 }, g);
        el("path", { d: "M330 1920 A220 220 0 0 1 750 1920", fill: "none", stroke: "#f8fafc", "stroke-width": 5 }, g);
        (o.zones || []).forEach(function (z) {
          el("rect", { x: z.x, y: z.y, width: z.w, height: z.h, fill: z.color || "#fde047", opacity: 0.25, stroke: z.color || "#fde047", "stroke-width": 5 }, g);
        });
        if (o.net !== false) {
          var gy = hy + 22;
          el("path", { d: "M425 " + gy + " L435 " + (gy - 82) + " L645 " + (gy - 82) + " L655 " + gy, fill: "rgba(255,255,255,0.08)", stroke: "#1e293b", "stroke-width": 6 }, g);
          for (var nx = 445; nx <= 635; nx += 18) el("line", { x1: nx, y1: gy - 80, x2: nx, y2: gy, stroke: "#334155", "stroke-width": 2, opacity: 0.65 }, g);
          for (var ny = gy - 64; ny < gy; ny += 16) el("line", { x1: 432, y1: ny, x2: 648, y2: ny, stroke: "#334155", "stroke-width": 2, opacity: 0.65 }, g);
        }
        return g;
      },
      /** Smooth quadratic tactical arrow with curved shaft and oriented arrowhead. */
      tacticalArrow: function (o) {
        var g = group(o), x1 = o.x1, y1 = o.y1, cx = o.cx !== undefined ? o.cx : (x1 + o.x2) / 2, cy = o.cy !== undefined ? o.cy : (y1 + o.y2) / 2, x2 = o.x2, y2 = o.y2;
        var col = o.color || "#fb7185", sw = o.width || 16, a = Math.atan2(y2 - cy, x2 - cx), hl = o.head || 34;
        var bx = x2 - hl * 0.42 * Math.cos(a), by = y2 - hl * 0.42 * Math.sin(a);
        el("path", { id: sid_((o.id || "g-ta") + "-shaft"), d: "M" + x1 + " " + y1 + " Q" + cx + " " + cy + " " + f2(bx) + " " + f2(by), fill: "none", stroke: col, "stroke-width": sw, "stroke-linecap": "round", "stroke-dasharray": o.dashed ? "18 14" : null }, g);
        var p1x = x2 - hl * Math.cos(a - 0.5), p1y = y2 - hl * Math.sin(a - 0.5);
        var p2x = x2 - hl * Math.cos(a + 0.5), p2y = y2 - hl * Math.sin(a + 0.5);
        el("polygon", { id: sid_((o.id || "g-ta") + "-head"), points: f2(x2) + "," + f2(y2) + " " + f2(p1x) + "," + f2(p1y) + " " + f2(p2x) + "," + f2(p2y), fill: col }, g);
        return g;
      },
      /** Corner-bracketed dark slate DOS/terminal modal window; (x,y) is top-left corner. */
      termWindow: function (o) {
        var g = group(o, true), x = o.x || 150, y = o.y || 390, w = o.w || 780, h = o.h || 780, col = o.cornerColor || "#86efac", cl = 26;
        el("rect", { x: x, y: y, width: w, height: h, rx: 8, fill: o.fill || "rgba(13, 21, 34, 0.94)", stroke: "#475569", "stroke-width": 3 }, g);
        el("line", { x1: x, y1: y + 54, x2: x + w, y2: y + 54, stroke: "#334155", "stroke-width": 2 }, g);
        if (o.title) K.label({ in: "#" + (o.id || "g-win"), x: x + 22, y: y + 36, anchor: "start", text: o.title, size: 22, color: col, weight: 700 });
        var corners = [
          "M" + (x - 8) + " " + (y + cl) + " L" + (x - 8) + " " + (y - 8) + " L" + (x + cl) + " " + (y - 8),
          "M" + (x + w - cl) + " " + (y - 8) + " L" + (x + w + 8) + " " + (y - 8) + " L" + (x + w + 8) + " " + (y + cl),
          "M" + (x - 8) + " " + (y + h - cl) + " L" + (x - 8) + " " + (y + h + 8) + " L" + (x + cl) + " " + (y + h + 8),
          "M" + (x + w - cl) + " " + (y + h + 8) + " L" + (x + w + 8) + " " + (y + h + 8) + " L" + (x + w + 8) + " " + (y + h - cl),
        ];
        corners.forEach(function (cd) { el("path", { d: cd, fill: "none", stroke: col, "stroke-width": 5, "stroke-linecap": "square" }, g); });
        return g;
      },
      /** Tilted double-bordered editorial rubber stamp centred at (x, y). */
      rubberStamp: function (o) {
        var g = group(o), x = o.x || 540, y = o.y || 900, col = o.color || "#dc2626", ang = o.angle === undefined ? -8 : o.angle;
        var labelTxt = String(o.text || "VERIFIED"), w = Math.max(o.w || 220, labelTxt.length * 22 + 44), h = o.h || 104;
        var ig = el("g", { transform: "rotate(" + ang + " " + x + " " + y + ")" }, g);
        el("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 8, fill: "rgba(255,255,255,0.9)", stroke: col, "stroke-width": 6 }, ig);
        el("rect", { x: x - w / 2 + 8, y: y - h / 2 + 8, width: w - 16, height: h - 16, rx: 4, fill: "none", stroke: col, "stroke-width": 2 }, ig);
        K.label({ in: "#" + (o.id || "g-stamp2"), x: x, y: y + 10, text: labelTxt, size: 28, color: col, weight: 900 });
        ig.appendChild(g.lastChild);
        return g;
      },
      /** Cream specification table at top-left (x, y). Accepts {label,value} objects OR [label,value,highlight?] pairs. */
      specSheet: function (o) {
        var g = group(o), x = o.x || 200, y = o.y || 480, w = o.w || 680, rows = o.rows || [];
        var rh = rows.length >= 4 ? 88 : 104, h = 96 + rows.length * rh;
        el("rect", { x: x, y: y, width: w, height: h, rx: 8, fill: "#faf6e8", stroke: "#0f172a", "stroke-width": 4 }, g);
        el("rect", { x: x, y: y, width: w, height: 60, rx: 6, fill: "#1e293b" }, g);
        K.label({ in: "#" + (o.id || "g-spec"), x: x + w / 2, y: y + 40, text: o.header || "SPEC SHEET", size: 26, color: "#f8fafc", weight: 800 });
        rows.forEach(function (rw, idx) {
          var isArr = Array.isArray(rw);
          var lbl = isArr ? String(rw[0] == null ? "" : rw[0]) : String((rw && (rw.label || rw.k || rw.name || rw.title)) || "");
          var val = isArr ? String(rw[1] == null ? "" : rw[1]) : String((rw && (rw.value || rw.v || rw.status)) || "");
          var hi = isArr ? Boolean(rw[2]) : Boolean(rw && rw.highlight);
          var scol = (!isArr && rw && rw.statusColor) ? rw.statusColor : (hi ? "#dc2626" : "#15803d");
          var ry = y + 84 + idx * rh;
          if (hi) el("rect", { x: x + 12, y: ry - 10, width: w - 24, height: rh - 10, rx: 8, fill: "#fef08a" }, g);
          el("line", { x1: x + 22, y1: ry + rh - 14, x2: x + w - 22, y2: ry + rh - 14, stroke: "#d6d3c4", "stroke-width": 2 }, g);
          K.label({ in: "#" + (o.id || "g-spec"), x: x + 32, y: ry + 24, anchor: "start", text: lbl, size: 24, color: "#0f172a", weight: 700 });
          K.label({ in: "#" + (o.id || "g-spec"), x: x + w - 32, y: ry + 64, anchor: "end", text: val, size: 26, color: scol, weight: 900 });
          if (hi) el("line", { x1: x + w - 220, y1: ry + 72, x2: x + w - 30, y2: ry + 72, stroke: "#dc2626", "stroke-width": 4 }, g);
        });
        return g;
      },
      /** Emerald PCB silicon microchip with gold edge pins and shader grid matrix. */
      chip: function (o) {
        var g = group(o), x = o.x || 240, y = o.y || 620, w = o.w || 220, h = o.h || 170;
        el("rect", { x: x, y: y, width: w, height: h, rx: 10, fill: "#15803d", stroke: "#052e16", "stroke-width": 4 }, g);
        for (var p = 18; p < w - 12; p += 20) {
          el("rect", { x: x + p, y: y - 7, width: 10, height: 10, fill: "#facc15" }, g);
          el("rect", { x: x + p, y: y + h - 3, width: 10, height: 10, fill: "#facc15" }, g);
        }
        el("rect", { x: x + 24, y: y + 22, width: w - 48, height: h - 44, rx: 6, fill: "#0f172a", stroke: "#475569", "stroke-width": 3 }, g);
        var cols = 4, rows = 3, cw = (w - 68) / cols, ch = (h - 60) / rows;
        for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
          var active = (r + c) % 3 === 0 ? "#facc15" : (c % 2 === 0 ? "#22d3ee" : "#334155");
          el("rect", { x: x + 36 + c * cw, y: y + 32 + r * ch, width: cw - 6, height: ch - 6, rx: 2, fill: active }, g);
        }
        return g;
      },
      /** Dual-fan graphics card vector hardware unit with rotatable fan groups. */
      gpuCard: function (o) {
        var g = group(o), id = o.id || "g-gpu", x = o.x || 240, y = o.y || 620, w = o.w || 600, h = o.h || 200;
        el("rect", { x: x, y: y, width: w, height: h, rx: 12, fill: "#334155", stroke: "#0f172a", "stroke-width": 5 }, g);
        el("rect", { x: x + 16, y: y + 14, width: w - 32, height: h - 28, rx: 8, fill: "#1e293b", stroke: "#64748b", "stroke-width": 2 }, g);
        el("rect", { x: x + 40, y: y + h, width: w * 0.42, height: 18, fill: "#eab308" }, g);
        [0.3, 0.7].forEach(function (fx, fi) {
          var cx = x + w * fx, cy = y + h / 2 + 8, fr = h * 0.34;
          el("circle", { cx: cx, cy: cy, r: fr, fill: "#0f172a", stroke: "#64748b", "stroke-width": 4 }, g);
          var hub = el("g", { transform: "translate(" + cx + " " + cy + ")" }, g);
          var fg = el("g", { id: sid_(id + "-f" + (fi + 1)) }, hub);
          el("circle", { cx: 0, cy: 0, r: fr, fill: "transparent" }, fg);
          for (var b = 0; b < 6; b++) {
            var ba = b * Math.PI / 3;
            el("line", { x1: 0, y1: 0, x2: f2(fr * 0.85 * Math.cos(ba)), y2: f2(fr * 0.85 * Math.sin(ba)), stroke: "#94a3b8", "stroke-width": 8, "stroke-linecap": "round" }, fg);
          }
          el("circle", { cx: 0, cy: 0, r: fr * 0.25, fill: "#475569" }, hub);
        });
        K.label({ in: "#" + id, x: x + w / 2, y: y + 36, text: o.title || "GPU", size: 22, color: "#f8fafc", weight: 800 });
        return g;
      },
      /** Vertical thermometer gauge with graduated scale and animatable #<id>-level bar. */
      thermometer: function (o) {
        var g = group(o), id = o.id || "g-therm", cx = o.x || 320, y = o.y || 760, h = o.h || 260, pct = o.level === undefined ? 0.65 : o.level;
        el("rect", { x: cx - 18, y: y, width: 36, height: h, rx: 18, fill: "#f8fafc", stroke: "#0f172a", "stroke-width": 5 }, g);
        el("circle", { cx: cx, cy: y + h, r: 34, fill: "#f8fafc", stroke: "#0f172a", "stroke-width": 5 }, g);
        var lh = Math.max(24, (h - 24) * pct);
        el("rect", { id: sid_(id + "-level"), x: cx - 10, y: y + h - lh, width: 20, height: lh, rx: 8, fill: o.color || "#ef4444" }, g);
        el("circle", { cx: cx, cy: y + h, r: 22, fill: o.color || "#ef4444" }, g);
        for (var tk = 24; tk < h - 20; tk += 36) el("line", { x1: cx + 22, y1: y + tk, x2: cx + 38, y2: y + tk, stroke: "#cbd5e1", "stroke-width": 3 }, g);
        return g;
      },
      /** Seeded deterministic Mulberry32 PRNG (returns fn() in [0, 1)). Safe replacement for Math.random. */
      rng: function (seed) {
        var s = (seed >>> 0) || 1337;
        return function () {
          s |= 0; s = (s + 0x6D2B79F5) | 0;
          var t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      },
      /** Ease helpers for Canvas2D / 3D frame functions. */
      ease: {
        clamp: function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
        lerp: function (a, b, t) { return a + (b - a) * t; },
        smoothstep: function (e0, e1, x) { var t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1))); return t * t * (3 - 2 * t); },
        outCubic: function (t) { t = Math.max(0, Math.min(1, t)); return 1 - Math.pow(1 - t, 3); },
        outBack: function (t) { t = Math.max(0, Math.min(1, t)) - 1; var s = 1.70158; return 1 + (s + 1) * t * t * t + s * t * t; },
      },
      /** Resolved hex/CSS palette colors of the current scene stage. */
      palette: function () {
        var cs = getComputedStyle(root);
        var get = function (v, fb) { var val = cs.getPropertyValue(v).trim(); return val || fb; };
        return {
          ground: get("--ground", "#0b0f17"),
          ink: get("--ink", "#f1f5f9"),
          accent: get("--accent", "#38bdf8"),
          accent2: get("--accent2", "#fbbf24"),
          dim: get("--dim", "#94a3b8"),
          grid: get("--grid", "#1e293b"),
        };
      },
      /** HiDPI Canvas2D layer deterministic over the scene's GSAP timeline.
       *  fn(ctx, p, tLocal, info) where p in [0,1], info = { W, H, D, colors, rng, ease }. */
      canvas2d: function (tl, fn, o) {
        var opts = o || {};
        var cw = opts.w || compW, ch = opts.h || compH;
        var dur = opts.duration || Number(root.getAttribute("data-dur")) || 5;
        var start = opts.start !== undefined ? opts.start : (Number(root.getAttribute("data-start")) || 0);
        var cv = document.createElement("canvas");
        cv.width = cw; cv.height = ch;
        cv.className = "g-cv";
        cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:" + (opts.z || 1);
        root.insertBefore(cv, root.firstChild);
        var ctx = cv.getContext("2d");
        var pal = K.palette();
        var info = { W: cw, H: ch, D: dur, colors: pal, rng: K.rng(opts.seed || 42), ease: K.ease };
        var state = { p: 0 };
        var loggedErr = false;
        var paint = function (p) {
          info.rng = K.rng(opts.seed || 42);
          ctx.save();
          if (opts.clear !== false) ctx.clearRect(0, 0, cw, ch);
          try { fn(ctx, p, p * dur, info); } catch (e) { if (!loggedErr) { loggedErr = true; console.error("canvas2d", sid, e); } }
          ctx.restore();
        };
        paint(0);
        if (tl && typeof tl.to === "function") {
          tl.to(state, { p: 1, duration: dur, ease: "none", onUpdate: function () { paint(state.p); } }, start);
        }
        return cv;
      },
      /** Shared single-WebGL Three.js 3D stage per video (avoids Chrome WebGL context caps).
       *  setupFn(THREE, scene, camera, info) runs once; renderFn(THREE, scene, camera, p, tLocal, state, info) runs on timeline tick. */
      scene3d: function (tl, setupFn, renderFn, o) {
        var T = window.THREE;
        if (!T) return null;
        var opts = o || {};
        var glCanvas = document.getElementById("stage-gl");
        if (!glCanvas) return null;
        if (!window.__STUDIO_3D) {
          try {
            var renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
            renderer.setPixelRatio(1);
            renderer.setSize(glCanvas.width || compW, glCanvas.height || compH, false);
            renderer.outputColorSpace = T.SRGBColorSpace;
            renderer.toneMapping = T.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.08;
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = T.PCFSoftShadowMap;
            var ec = document.createElement("canvas"); ec.width = 256; ec.height = 128;
            var eg = ec.getContext("2d");
            var grad = eg.createLinearGradient(0, 0, 0, 128);
            grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.45, "#cbd5e1"); grad.addColorStop(0.55, "#334155"); grad.addColorStop(1, "#0f172a");
            eg.fillStyle = grad; eg.fillRect(0, 0, 256, 128);
            eg.fillStyle = "rgba(255,255,255,0.95)"; eg.fillRect(36, 18, 64, 24); eg.fillRect(154, 16, 68, 28);
            var envTex = new T.CanvasTexture(ec);
            envTex.mapping = T.EquirectangularReflectionMapping;
            envTex.colorSpace = T.SRGBColorSpace;
            window.__STUDIO_3D = {
              renderer: renderer, envTex: envTex, list: [], lastKey: "",
              renderAt: function (t) {
                var chosen = null;
                for (var idx = 0; idx < this.list.length; idx++) {
                  var item = this.list[idx];
                  if (t >= item.start - 0.001 && t < item.start + item.dur) chosen = item;
                }
                if (!chosen) { glCanvas.style.opacity = "0"; return; }
                glCanvas.style.opacity = "1";
                var p = Math.max(0, Math.min(1, (t - chosen.start) / (chosen.dur || 1)));
                chosen.draw(p);
              }
            };
          } catch (e) { console.error("scene3d init", e); return null; }
        }
        var mgr = window.__STUDIO_3D;
        var pal = K.palette();
        var cw = glCanvas.width || compW, ch = glCanvas.height || compH;
        var scene = new T.Scene();
        scene.environment = mgr.envTex;
        scene.environmentIntensity = opts.envIntensity !== undefined ? opts.envIntensity : 0.72;
        var isLight = /^#[def]/i.test(pal.ground);
        scene.add(new T.HemisphereLight(isLight ? 0xffffff : 0xdbeafe, isLight ? 0xcbd5e1 : 0x0f172a, opts.hemi !== undefined ? opts.hemi : (isLight ? 0.92 : 0.78)));
        var key = new T.DirectionalLight(isLight ? 0xfff8eb : 0xffffff, opts.keyIntensity !== undefined ? opts.keyIntensity : (isLight ? 2.4 : 2.1));
        key.position.set(8, 13, 9);
        key.castShadow = true;
        key.shadow.mapSize.set(1024, 1024);
        key.shadow.bias = -0.0002;
        scene.add(key);
        var rim = new T.DirectionalLight(new T.Color(pal.accent2 || "#4fc3d9"), opts.rimIntensity !== undefined ? opts.rimIntensity : 0.85);
        rim.position.set(-9, 6, -8);
        scene.add(rim);
        var camera = new T.PerspectiveCamera(opts.fov || 34, cw / ch, 0.1, 200);
        camera.position.set(0, 3.2, 10);
        camera.lookAt(0, 0, 0);
        var dur = opts.duration || Number(root.getAttribute("data-dur")) || 5;
        var start = opts.start !== undefined ? opts.start : (Number(root.getAttribute("data-start")) || 0);
        var info = { W: cw, H: ch, D: dur, colors: pal, rng: K.rng(opts.seed || 77), ease: K.ease };
        var uState = {};
        try { uState = (setupFn && setupFn(T, scene, camera, info)) || {}; } catch (e) { console.error("scene3d setup", sid, e); }
        camera.updateProjectionMatrix();
        var draw3d = function (p) {
          try { if (renderFn) renderFn(T, scene, camera, p, p * dur, uState, info); } catch (e) { console.error("scene3d frame", sid, e); }
          mgr.renderer.render(scene, camera);
        };
        mgr.list.push({ sid: sid, start: start, dur: dur, draw: draw3d });
        if (mgr.list.length === 1) mgr.renderAt(0);
        return { scene: scene, camera: camera, state: uState };
      },
      /** Two-tone security shield card centred horizontally at x with top edge y (total height ~455). */
      shieldCard: function (o) {
        var outer = group(o), cx = o.x || 540, y = o.y || 520, w = o.w || 460, col = o.color || "#22c55e", sc = o.scale || 1;
        var g = sc !== 1 ? el("g", { transform: "translate(" + cx + " " + y + ") scale(" + sc + ") translate(" + (-cx) + " " + (-y) + ")" }, outer) : outer;
        el("circle", { cx: cx, cy: y + 110, r: 120, fill: col, opacity: 0.16 }, g);
        el("path", { d: "M" + cx + " " + (y + 10) + " L" + (cx + 115) + " " + (y + 54) + " L" + (cx + 100) + " " + (y + 160) + " Q" + cx + " " + (y + 235) + " " + cx + " " + (y + 235) + " Q" + cx + " " + (y + 235) + " " + (cx - 100) + " " + (y + 160) + " L" + (cx - 115) + " " + (y + 54) + " Z", fill: col, stroke: "#052e16", "stroke-width": 6 }, g);
        el("polyline", { points: (cx - 46) + "," + (y + 118) + " " + (cx - 12) + "," + (y + 152) + " " + (cx + 54) + "," + (y + 82), fill: "none", stroke: "#ffffff", "stroke-width": 20, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
        el("rect", { x: cx - w / 2, y: y + 265, width: w, height: 190, rx: 14, fill: "#142033", stroke: "#94a3b8", "stroke-width": 4 }, g);
        K.label({ in: "#" + (o.id || "g-shield"), x: cx, y: y + 325, text: o.label || "SYSTEM GUARD", size: 28, color: "#f8fafc", weight: 800 });
        if (sc !== 1) g.appendChild(outer.lastChild);
        var pillStr = "● " + (o.pill || "ON"), pw = Math.max(192, pillStr.length * 24 + 54);
        el("rect", { x: cx - pw / 2, y: y + 356, width: pw, height: 68, rx: 12, fill: "#052e16", stroke: col, "stroke-width": 4 }, g);
        K.label({ in: "#" + (o.id || "g-shield"), x: cx, y: y + 402, text: pillStr, size: 30, color: col, weight: 900 });
        if (sc !== 1) g.appendChild(outer.lastChild);
        return outer;
      },
      /**
       * Recognizable vector map outlines (normalized 0..100 box) for historical/atlas stickman docs.
       * Regions: "nigeria" | "africa" | "eurasia" | "europe" | "antarctica-ross" | "world".
       */
      map: function (o) {
        var g = group(o), x = o.x || 90, y = o.y || 320, w = o.w || 900, h = o.h || 620;
        var pal = K.palette();
        var MAPS = {
          nigeria: {
            outline: "M12,18 L34,12 L58,15 L78,10 L90,26 L86,44 L92,58 L76,72 L66,88 L46,84 L32,82 L16,74 L10,56 L16,38 Z",
            highlight: "M58,56 L78,52 L88,62 L76,72 L66,88 L56,82 L54,68 Z",
          },
          africa: {
            outline: "M24,10 L54,8 L72,18 L78,34 L88,42 L78,56 L70,74 L58,92 L48,92 L42,74 L38,54 L26,48 L14,42 L12,26 Z",
            highlight: "M32,42 L44,40 L48,50 L40,54 L32,50 Z",
          },
          eurasia: {
            outline: "M6,42 L12,30 L22,26 L30,18 L44,14 L68,12 L88,18 L94,30 L84,42 L86,54 L78,58 L74,72 L68,58 L56,66 L48,56 L36,54 L26,48 L18,52 L10,48 Z",
            highlight: "M24,32 L46,24 L70,22 L86,28 L84,44 L72,48 L56,46 L38,44 L26,42 Z",
          },
          europe: {
            outline: "M14,68 L22,52 L32,48 L30,30 L44,18 L58,12 L72,18 L76,34 L88,38 L86,62 L72,68 L62,78 L52,66 L42,80 L34,74 L24,78 Z",
            highlight: "M38,44 L58,40 L62,56 L42,60 Z",
          },
          "antarctica-ross": {
            outline: "M8,78 L16,58 L28,46 L34,26 L46,16 L58,20 L68,38 L80,46 L90,62 L92,82 L74,88 L50,86 L26,90 Z",
            highlight: "M36,42 L64,42 L62,62 L40,62 Z",
          },
          world: {
            outline: "M6,24 L26,20 L30,38 L22,50 L28,62 L24,84 L18,84 L14,60 L8,40 Z M44,22 L58,18 L60,34 L50,36 L44,30 Z M44,40 L60,38 L64,58 L56,82 L48,80 L44,58 Z M60,18 L90,22 L92,46 L82,58 L72,50 L62,40 Z M78,66 L92,66 L92,80 L78,80 Z",
            highlight: "M48,46 L56,46 L56,56 L48,56 Z",
          },
        };
        var spec = MAPS[o.region] || MAPS.world;
        var sx = w / 100, sy = h / 100;
        if (o.ocean !== false) el("rect", { x: x, y: y, width: w, height: h, rx: o.rx || 12, fill: o.oceanFill || (pal.grid || "#1e293b"), opacity: o.oceanOpacity || 0.25, stroke: o.border || pal.dim, "stroke-width": 2 }, g);
        var mapG = el("g", { transform: "translate(" + x + " " + y + ") scale(" + sx + " " + sy + ")" }, g);
        el("path", { d: spec.outline, fill: o.fill || pal.ground, stroke: o.stroke || pal.ink, "stroke-width": Math.max(1.5, 2.8 / ((sx + sy) / 2)), "stroke-linejoin": "round" }, mapG);
        if (o.highlight !== false && spec.highlight) {
          el("path", { d: spec.highlight, fill: o.highlightFill || pal.accent, opacity: o.highlightOpacity || 0.72, stroke: o.highlightStroke || pal.ink, "stroke-width": Math.max(1, 1.8 / ((sx + sy) / 2)), "stroke-linejoin": "round" }, mapG);
        }
        (o.routes || []).forEach(function (rt) {
          var pts = (rt.points || []).map(function (pt) { return (pt[0] * sx + x) + "," + (pt[1] * sy + y); }).join(" ");
          if (pts) el("polyline", { points: pts, fill: "none", stroke: rt.color || pal.accent2, "stroke-width": rt.width || 4, "stroke-dasharray": rt.dashed === false ? "none" : "10 8", "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
        });
        (o.pins || []).forEach(function (p, i) {
          var px = x + p.x * sx, py = y + p.y * sy;
          var pg = el("g", { id: (o.id || "g-map") + "-pin-" + i }, g);
          el("circle", { cx: px, cy: py, r: p.r || 9, fill: p.color || pal.accent, stroke: pal.ink, "stroke-width": 2.5 }, pg);
          if (p.label) K.label({ in: "#" + pg.getAttribute("id"), x: px, y: py - (p.r || 9) - 10, text: p.label, kind: "mono", size: p.labelSize || 24, color: p.labelColor || pal.ink });
        });
        return g;
      },
      /** Historically verified vector flags ("nigeria"|"biafra"|"norway"|"uk"|"france"|"usa") with optional pole. */
      flag: function (o) {
        var g = group(o), x = o.x || 120, y = o.y || 240, w = o.w || 180, h = o.h || 120;
        var stroke = o.stroke || K.palette().ink;
        if (o.pole !== false) {
          el("line", { x1: x, y1: y - 10, x2: x, y2: y + h + (o.poleExtra || 120), stroke: stroke, "stroke-width": 6, "stroke-linecap": "round" }, g);
        }
        var c = o.country || "nigeria";
        el("rect", { x: x, y: y, width: w, height: h, fill: "#ffffff", stroke: stroke, "stroke-width": 2.5 }, g);
        if (c === "nigeria") {
          el("rect", { x: x, y: y, width: w / 3, height: h, fill: "#008751" }, g);
          el("rect", { x: x + (2 * w) / 3, y: y, width: w / 3, height: h, fill: "#008751" }, g);
        } else if (c === "biafra") {
          el("rect", { x: x, y: y, width: w, height: h / 3, fill: "#ce1126" }, g);
          el("rect", { x: x, y: y + h / 3, width: w, height: h / 3, fill: "#111111" }, g);
          el("rect", { x: x, y: y + (2 * h) / 3, width: w, height: h / 3, fill: "#008751" }, g);
          el("rect", { x: x + w * 0.34, y: y + h * 0.59, width: w * 0.32, height: h * 0.045, fill: "#fcd116" }, g);
          el("path", { d: "M" + (x + w * 0.39) + "," + (y + h * 0.57) + " A" + (w * 0.11) + "," + (h * 0.15) + " 0 0,1 " + (x + w * 0.61) + "," + (y + h * 0.57) + " Z", fill: "#fcd116" }, g);
        } else if (c === "norway") {
          el("rect", { x: x, y: y, width: w, height: h, fill: "#ba0c2f" }, g);
          el("rect", { x: x + w * 0.28, y: y, width: w * 0.18, height: h, fill: "#ffffff" }, g);
          el("rect", { x: x, y: y + h * 0.36, width: w, height: h * 0.28, fill: "#ffffff" }, g);
          el("rect", { x: x + w * 0.32, y: y, width: w * 0.1, height: h, fill: "#00205b" }, g);
          el("rect", { x: x, y: y + h * 0.42, width: w, height: h * 0.16, fill: "#00205b" }, g);
        } else if (c === "france") {
          el("rect", { x: x, y: y, width: w / 3, height: h, fill: "#002395" }, g);
          el("rect", { x: x + (2 * w) / 3, y: y, width: w / 3, height: h, fill: "#ed2939" }, g);
        } else if (c === "uk") {
          el("rect", { x: x, y: y, width: w, height: h, fill: "#012169" }, g);
          el("line", { x1: x, y1: y, x2: x + w, y2: y + h, stroke: "#ffffff", "stroke-width": h * 0.22 }, g);
          el("line", { x1: x + w, y1: y, x2: x, y2: y + h, stroke: "#ffffff", "stroke-width": h * 0.22 }, g);
          el("line", { x1: x, y1: y, x2: x + w, y2: y + h, stroke: "#c8102e", "stroke-width": h * 0.1 }, g);
          el("line", { x1: x + w, y1: y, x2: x, y2: y + h, stroke: "#c8102e", "stroke-width": h * 0.1 }, g);
          el("rect", { x: x + w * 0.4, y: y, width: w * 0.2, height: h, fill: "#ffffff" }, g);
          el("rect", { x: x, y: y + h * 0.36, width: w, height: h * 0.28, fill: "#ffffff" }, g);
          el("rect", { x: x + w * 0.44, y: y, width: w * 0.12, height: h, fill: "#c8102e" }, g);
          el("rect", { x: x, y: y + h * 0.42, width: w, height: h * 0.16, fill: "#c8102e" }, g);
        } else if (c === "usa") {
          for (var s = 0; s < 13; s++) el("rect", { x: x, y: y + (s * h) / 13, width: w, height: h / 13 + 0.5, fill: s % 2 === 0 ? "#b22234" : "#ffffff" }, g);
          el("rect", { x: x, y: y, width: w * 0.42, height: (h * 7) / 13, fill: "#3c3b6e" }, g);
        }
        el("rect", { x: x, y: y, width: w, height: h, fill: "none", stroke: stroke, "stroke-width": 2.5 }, g);
        return g;
      },
      /** Hand-inked chapter landmark card ("Step 1", "Part 2: ...") for deep-short / deep-lesson acts. */
      chapterCard: function (o) {
        var g = group(o), cx = o.x || 540, cy = o.y || 760, w = o.w || 460, h = o.h || 200;
        var pal = K.palette();
        el("rect", { x: cx - w / 2 + 6, y: cy - h / 2 + 6, width: w, height: h, rx: 14, fill: pal.ink, opacity: 0.14 }, g);
        el("rect", { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 14, fill: o.fill || pal.ground, stroke: o.stroke || pal.ink, "stroke-width": 3.5 }, g);
        K.label({ in: "#" + (o.id || "g-chap"), x: cx, y: o.title ? cy - 10 : cy + 16, text: o.step || "STEP 1", kind: "serif", size: o.size || 62, color: o.color || pal.ink, weight: 800 });
        if (o.title) K.label({ in: "#" + (o.id || "g-chap"), x: cx, y: cy + 48, text: o.title, kind: "mono", size: 28, color: pal.dim, weight: 600 });
        return g;
      },
      /** Persistent color-locked concept HUD pills (e.g. [π = half a turn] [i = quarter turn] [e = growth]). */
      legendHud: function (o) {
        var g = group(o), items = o.items || [], cx = o.x || 540, y = o.y || 220, gap = o.gap || 18, h = o.h || 48;
        var widths = items.map(function (it) { return Math.max(150, String(it.text || "").length * 16 + 44); });
        var total = widths.reduce(function (a, b) { return a + b; }, 0) + Math.max(0, items.length - 1) * gap;
        var cur = cx - total / 2;
        items.forEach(function (it, i) {
          var pw = widths[i];
          var pid = (o.id || "g-hud") + "-" + i;
          var pg = el("g", { id: pid }, g);
          el("rect", { x: cur, y: y, width: pw, height: h, rx: 10, fill: it.color || K.palette().accent, stroke: it.stroke || "none" }, pg);
          K.label({ in: "#" + pid, x: cur + pw / 2, y: y + h * 0.66, text: String(it.text || ""), kind: "mono", size: it.size || 24, color: it.textColor || "#0b1120", weight: 700 });
          cur += pw + gap;
        });
        return g;
      },
    };
    return K;
  };
})();
