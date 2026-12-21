import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildFilmData, extractHtml, injectFilmData, lintFilm, probeFilm, usesFilmMode } from "../src/pipeline/film.ts";
import { mockExplainerHtml } from "../src/explainer/mock.ts";
import { loadArtStyle } from "../src/styles.ts";
import { loadConfig, loadFormat, type Project } from "../src/project.ts";
import type { Script, Timing } from "../src/types.ts";

const mockScene = () => mockExplainerHtml({
  styleId: "stomp-drum-typography",
  styleLabel: "Stomp Drum Typography",
  topic: "Why octopuses have three hearts",
  title: "Why Octopuses Have Three Hearts",
  duration: 5,
  fps: 24,
});

test("lintFilm accepts a clean ExplainerStage scene and rejects unsafe or incomplete HTML", () => {
  const valid = mockScene();
  assert.deepEqual(lintFilm(valid), []);

  assert.ok(lintFilm("<div>hello</div>").length > 0);
  assert.ok(lintFilm(valid.replace("</html>", "\n<script>Math.random();</script></html>")).some(p => p.includes("deterministic")));
  assert.ok(lintFilm(valid.replace("</body>", '\n<script>const u = "https://cdn.example.com/x.js";</script></body>')).some(p => p.includes("external URLs")));
  assert.ok(lintFilm(valid.replace(/(<script type="module">)/, '$1\nconst bad = st.drawText({ text: "x" });')).some(p => p.includes("positional arguments")));
  assert.ok(lintFilm(valid.replace("</html>", "\n<canvas id=\"canvas\"></canvas></html>")).some(p => p.includes("<canvas>")));
  assert.ok(lintFilm(valid.replace("</html>", "\n<script>var x = d3 ? 1 : 0;</script></html>")).some(p => p.includes("d3")));
  assert.ok(lintFilm(valid.slice(0, valid.length - 20)).some(p => p.includes("truncated")));
});

test("extractHtml unwraps fenced HTML blocks cleanly", () => {
  const wrapped = "Here you go:\n```html\n<!doctype html><html><body>ok</body></html>\n```";
  assert.equal(extractHtml(wrapped), "<!doctype html><html><body>ok</body></html>");
});

test("buildFilmData and injectFilmData lock shots and captions to Kokoro timing", () => {
  const dir = mkdtempSync(join(tmpdir(), "sss-film-data-"));
  try {
    writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "explainer", topic: "Brake rotors", style: "brushless-stator-cutaway" }));
    const pr: Project = {
      slug: "test-film",
      dir,
      p: (...parts) => join(dir, ...parts),
      config: { ...loadConfig(), video: { ...loadConfig().video, width: 1080, height: 1920, fps: 24 } },
      format: loadFormat("explainer"),
      style: loadArtStyle("brushless-stator-cutaway"),
      styleOptions: {},
      dramaStyle: null,
    };
    assert.equal(usesFilmMode(pr), true);

    const script: Script = {
      title: "Why Disc Brakes Don't Melt",
      format: "explainer",
      hook: "Red hot steel still stops you.",
      cta: "Which pass would test yours?",
      scenes: [
        { id: "s1", narration: "Red hot steel still stops you.", onScreen: "1,150°C", visual: { prompt: "Rotor hero shot", motion: "push-in" } },
        { id: "s2", narration: "Hollow vanes pump cool air outward.", onScreen: "AIR PUMP", visual: { prompt: "Slide plates apart", motion: "rise" } },
      ],
    };
    const timing: Timing = {
      scenes: [
        { id: "s1", start: 0, duration: 4.0 },
        { id: "s2", start: 4.0, duration: 4.5 },
      ],
      words: [
        { text: "Red", start: 0, end: 0.5 },
        { text: "hot", start: 0.5, end: 1.0 },
        { text: "steel.", start: 1.0, end: 1.8 },
      ],
      total: 8.5,
    };

    const data = buildFilmData(pr, script, timing);
    assert.equal(data.duration, 8.5);
    assert.equal(data.aspect, "9:16");
    assert.equal(data.shots.length, 2);
    assert.equal(data.shots[1].start, 4);
    assert.equal(data.captions.length, 1);
    assert.equal(data.captions[0].text, "Red hot steel.");

    const injected = injectFilmData("<!doctype html><html><head><title>x</title></head><body></body></html>", data);
    assert.match(injected, /<script id="explainer-data">window\.__EXPLAINER_DATA__ = /);
    assert.match(injected, /Why Disc Brakes Don't Melt/);
    // Replacing existing block stays idempotent (exactly one explainer-data tag)
    const twice = injectFilmData(injected, { ...data, duration: 9.0 });
    assert.equal((twice.match(/id="explainer-data"/g) || []).length, 1);
    assert.match(twice, /"duration":9/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("probeFilm validates a staged ExplainerStage scene in headless Chrome", { timeout: 90_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sss-film-probe-"));
  try {
    writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "explainer", topic: "Three hearts", style: "stomp-drum-typography" }));
    const cfg = loadConfig();
    const pr: Project = {
      slug: "test-probe",
      dir,
      p: (...parts) => join(dir, ...parts),
      config: { ...cfg, video: { ...cfg.video, width: 1920, height: 1080, fps: 24 } },
      format: loadFormat("explainer"),
      style: loadArtStyle("stomp-drum-typography"),
      styleOptions: {},
      dramaStyle: null,
    };
    const script: Script = {
      title: "Why Octopuses Have Three Hearts",
      format: "explainer",
      hook: "Three hearts, blue blood.",
      cta: "Follow for more.",
      scenes: [{ id: "s1", narration: "Three hearts, blue blood.", visual: { prompt: "Octopus", motion: "push-in" } }],
    };
    const timing: Timing = {
      scenes: [{ id: "s1", start: 0, duration: 5 }],
      words: [
        { text: "Three", start: 0.1, end: 0.5 },
        { text: "hearts,", start: 0.5, end: 1.0 },
        { text: "blue", start: 1.0, end: 1.5 },
        { text: "blood.", start: 1.5, end: 2.0 },
      ],
      total: 5,
    };
    const data = buildFilmData(pr, script, timing);
    writeFileSync(join(dir, "script.json"), JSON.stringify(script));
    writeFileSync(join(dir, "timing.json"), JSON.stringify(timing));
    const html = injectFilmData(mockExplainerHtml({
      styleId: pr.style!.id,
      styleLabel: pr.style!.label,
      topic: "Three hearts",
      title: script.title,
      duration: data.duration,
      fps: data.fps,
      palette: pr.style!.swatch,
      data,
    }), data);
    mkdirSync(join(dir, "video"), { recursive: true });
    writeFileSync(join(dir, "video", "film.html"), html);
    const res = await probeFilm(pr);
    assert.equal(res.ok, true, `probeFilm failed: ${res.issues.join("; ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
