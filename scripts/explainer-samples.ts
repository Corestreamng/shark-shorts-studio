/**
 * Generate brief 5-second 480p explainer-video test samples on random topics
 * and random styles from the 132-style upstream catalog, using the local
 * OpenAI-compatible endpoint for every LLM call.
 *
 * Usage:
 *   node scripts/explainer-samples.ts [--n 5] [--out out/explainer-samples]
 *     [--aspect 16:9] [--fps 24] [--duration 5] [--seed 42]
 *     [--style <studio-style-id-or-upstream-slug> ...] [--topic "..." ...]
 *     [--max-attempts 3] [--no-validate]
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadEnv, log, round, slugify } from "../src/lib/util.ts";
import { ensureExplainerRepo, requireExplainerRoot, stageSceneHtml } from "../src/explainer/repo.ts";
import { generateExplainerScene } from "../src/explainer/generate.ts";
import { renderExplainerScene, capturePoster } from "../src/explainer/runtime.ts";
import { listArtStyles, resolveStyleId, loadArtStyle } from "../src/styles.ts";

loadEnv();

const TOPICS = [
  "Why octopuses have three hearts",
  "How a jet engine starts without a spark plug",
  "Why the sky turns red at sunset",
  "How noise-cancelling headphones work",
  "Why honey never spoils",
  "How GPS knows where you are",
  "Why your voice sounds different in recordings",
  "How fireflies make cold light",
  "Why bridges don't collapse in wind",
  "How a microwave heats food",
  "Why cats purr",
  "How fiber-optic internet carries light",
  "Why astronauts float in orbit",
  "How vaccines train the immune system",
  "Why volcanoes make lightning",
  "How a zipper works",
  "Why we dream",
  "How carbon capture pulls CO2 from air",
  "Why magnets lose strength when heated",
  "How a seatbelt saves your life",
  "Why deserts get cold at night",
  "How noise turns into music",
  "Why ships float when steel sinks",
  "How batteries store energy",
];

function argValues(flag: string): string[] {
  const out: string[] = [];
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) if (argv[i] === flag && argv[i + 1]) out.push(argv[++i]);
  return out;
}
function argValue(flag: string, fallback?: string): string | undefined {
  const vals = argValues(flag);
  return vals[vals.length - 1] ?? fallback;
}
function hasFlag(flag: string) { return process.argv.includes(flag); }
function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

if (hasFlag("--help") || hasFlag("-h")) {
  console.log(`Usage: node scripts/explainer-samples.ts [options]
  --n <count>            Number of samples (default 5)
  --out <dir>            Output directory (default out/explainer-samples)
  --aspect 16:9|9:16     Primary aspect (default 16:9; both aspects are validated)
  --fps <n>              Frames per second (default 24)
  --duration <seconds>   Clip length (default 5)
  --seed <n>             Deterministic random topic/style seed
  --style <id>           Pick a studio id or upstream slug (repeatable)
  --topic "..."          Topic for the next sample (repeatable)
  --max-attempts <n>     Repair attempts per sample (default 3)
  --only <slug>          Regenerate only matching sample slug(s) from the seeded batch
  --force                Regenerate even when an output already exists
  --no-validate          Skip headless Chrome validation (not recommended)`);
  process.exit(0);
}

const n = Math.max(1, Number(argValue("--n", "5")));
const outDir = resolve(argValue("--out", join(process.cwd(), "out", "explainer-samples"))!);
const aspect = (argValue("--aspect", "16:9") === "9:16" ? "9:16" : "16:9") as "16:9" | "9:16";
const fps = Number(argValue("--fps", "24"));
const duration = Number(argValue("--duration", "5"));
const maxAttempts = Number(argValue("--max-attempts", "3"));
const validate = !hasFlag("--no-validate");
const onlySlugs = argValues("--only");
const seed = Number(argValue("--seed", String(Date.now() % 1000000)));
const rng = mulberry32(seed);

async function main() {
  const root = await ensureExplainerRepo();
  requireExplainerRoot(root);
  mkdirSync(outDir, { recursive: true });

  const styles = listArtStyles();
  const styleArgs = argValues("--style");
  const topicArgs = argValues("--topic");
  const pickStyles: typeof styles = [];
  for (const raw of styleArgs) {
    const id = resolveStyleId(raw);
    pickStyles.push(loadArtStyle(id));
  }
  while (pickStyles.length < n) {
    if (!styles.length) break;
    pickStyles.push(styles[Math.floor(rng() * styles.length)]);
  }
  const topics: string[] = [...topicArgs];
  while (topics.length < n) topics.push(TOPICS[Math.floor(rng() * TOPICS.length)]);

  const resultsPath = join(outDir, "results.json");
  const existing: any[] = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, "utf8")) : [];
  const results: any[] = Array.isArray(existing) ? existing : [];
  console.log(`explainer samples: n=${n} aspect=${aspect} fps=${fps} duration=${duration}s out=${outDir} seed=${seed}`);

  for (let i = 0; i < n; i++) {
    const style = pickStyles[i];
    const topic = topics[i];
    const slug = `${String(i + 1).padStart(2, "0")}-${slugify(style.id)}`;
    if (onlySlugs.length && !onlySlugs.includes(slug)) continue;
    const dir = join(outDir, slug);
    mkdirSync(dir, { recursive: true });
    const htmlPath = join(dir, "index.html");
    const mp4Path = join(dir, "clip.mp4");
    const posterPath = join(dir, "poster.png");
    const resultPath = join(dir, "result.json");

    if (existsSync(resultPath) && existsSync(mp4Path) && !hasFlag("--force")) {
      const prev = JSON.parse(readFileSync(resultPath, "utf8"));
      const idx = results.findIndex((r: any) => r.slug === slug);
      if (idx >= 0) results[idx] = prev; else results.push(prev);
      console.log(`↷ skip ${slug} (already generated; use --force to redo)`);
      continue;
    }

    console.log(`\n▶ [${i + 1}/${n}] ${style.label} (${style.explainerExample}) — "${topic}"`);
    const started = Date.now();
    try {
      const gen = await generateExplainerScene({
        styleSlug: style.explainerExample!,
        styleLabel: style.label,
        topic,
        title: topic,
        duration,
        fps,
        aspect,
        mode: "short",
        validate,
        maxAttempts,
        timeoutMs: 400_000,
        retries: 6,
        log: (m: string) => console.log(`  ${m}`),
        onModel: info => console.log(`  model=${info.model}${info.routedVia ? ` routedVia=${info.routedVia}` : ""} elapsed=${info.elapsedMs}ms attempt=${info.attempts}`),
      });
      writeFileSync(htmlPath, gen.html);
      rmSync(join(dir, "failed-attempt.html"), { force: true });
      const staged = stageSceneHtml(root, `sample-${slug}`, gen.html);
      await renderExplainerScene({
        root,
        targetAbs: staged.absPath,
        aspect,
        fps,
        duration,
        scale: 0.5,
        outMp4: mp4Path,
        crf: 21,
        timeoutMs: 180_000,
      });
      await capturePoster({ root, targetAbs: staged.absPath, aspect, time: duration * 0.35, outPng: posterPath, scale: 0.5, timeoutMs: 180_000 });
      const result = {
        slug,
        topic,
        styleId: style.id,
        styleLabel: style.label,
        repoStyle: style.explainerExample,
        aspect,
        width: aspect === "9:16" ? 480 : 854,
        height: aspect === "9:16" ? 854 : 480,
        fps, duration,
        model: gen.model,
        ...(gen.routedVia ? { routedVia: gen.routedVia } : {}),
        provider: gen.provider,
        attempts: gen.attempts,
        elapsedMs: gen.elapsedMs,
        totalMs: Date.now() - started,
        validation: gen.validation ? {
          passed: gen.validation.passed,
          aspects: Object.fromEntries(Object.entries(gen.validation.aspects).map(([k, v]) => [k, {
            passed: v.passed, minPixelStd: v.minPixelStd, maxMotionDiff: v.maxMotionDiff, textCount: v.textCount, duration: v.duration,
          }])),
        } : null,
        files: { html: htmlPath, mp4: mp4Path, poster: posterPath },
        at: new Date().toISOString(),
      };
      writeFileSync(resultPath, JSON.stringify(result, null, 2));
      const idx = results.findIndex((r: any) => r.slug === slug);
      if (idx >= 0) results[idx] = result; else results.push(result);
      writeFileSync(resultsPath, JSON.stringify(results, null, 2));
      console.log(`  ✓ ${slug} → ${mp4Path} (${round((Date.now() - started) / 1000, 1)}s)`);
    } catch (e: any) {
      if (typeof e?.lastHtml === "string" && e.lastHtml) {
        try { writeFileSync(join(dir, "failed-attempt.html"), e.lastHtml); } catch { /* best effort */ }
      }
      const fail = { slug, topic, styleId: style.id, repoStyle: style.explainerExample, error: String(e?.message ?? e), totalMs: Date.now() - started, at: new Date().toISOString() };
      writeFileSync(resultPath, JSON.stringify(fail, null, 2));
      const idx = results.findIndex((r: any) => r.slug === slug);
      if (idx >= 0) results[idx] = fail; else results.push(fail);
      writeFileSync(resultsPath, JSON.stringify(results, null, 2));
      console.error(`  ✗ ${slug}: ${fail.error}`);
    }
  }
  const ok = results.filter((r: any) => !r.error).length;
  console.log(`\nDone. ${ok} successful sample(s) recorded in ${resultsPath}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(e => { console.error(e); process.exit(1); });
}
