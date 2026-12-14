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
    function sid_(id) { return id ? (id.indexOf("g-") === 0 ? sid + "-" + id : id) : undefined; }
    function sel(q) { return String(q).replace(/#g-/g, "#" + sid + "-g-").replace(/(^|[\s,>+~])\.g-/g, "$1#gfx-" + sid + " .g-"); }
    function stage() {
      var s = root.querySelector("svg[data-kit-stage]");
      if (!s) { s = el("svg", { width: 1080, height: 1920, viewBox: "0 0 1080 1920", "data-kit-stage": "1", style: "position:absolute;inset:0;overflow:visible" }); root.insertBefore(s, root.firstChild); }
      return s;
    }
    function parentOf(o) { return o && o.in ? root.querySelector(sel(o.in)) || stage() : stage(); }
    function group(o) { return el("g", { id: sid_(o.id), class: o.cls }, parentOf(o)); }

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
      /** Dial gauge with #<id>-needle rotatable around (cx, cy). */
      gauge: function (o) {
        var g = group(o), id = o.id || "g-gauge", cx = o.cx || 540, cy = o.cy || 900, r = o.r || 110;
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
    };
    return K;
  };
})();
