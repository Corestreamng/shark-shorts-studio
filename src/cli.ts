import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { checklistFor } from "./engine/checklist.ts";
import { CLI_NAME, cliInstall, cliRemove, cliStatus } from "./lib/cli-install.ts";
import { parseArgv } from "./lib/argv.ts";
import { dirname, extname, join } from "node:path";
import { directStage } from "./pipeline/direction.ts";
import { addPresenter, cleanPresenter, listPresenters, presenterFor, presenterPreviewSvg, removePresenter } from "./pipeline/presenters.ts";
import { ROOT, loadEnv, readJson, slugify, writeJson, ensureDir, WORK } from "./lib/util.ts";
import { loadConfig, loadFormat, openProject } from "./project.ts";
import { previewPace, savePace, type Pace } from "./pipeline/pace.ts";
import { runDoctor } from "./lib/doctor.ts";
import { plan, backtrace, readScript } from "./engine/graph.ts";
import { listHistory, restoreRevision, commitScript, type Change } from "./engine/history.ts";
import { reviseScript } from "./engine/revise.ts";
import { PaidConfirmRequired, STAGES, applyProposal, guardPaid, proposeFixes, runStage } from "./engine/stages.ts";
import { applyVariant, listVariants } from "./engine/variants.ts";
import { loadReview } from "./engine/review.ts";
import { referencePath } from "./engine/benchmark.ts";
import { runEval } from "./eval.ts";
import { cloneProject, createProject, setMediaFolders, setStyles } from "./engine/brief.ts";
import { importProjectAssets, saveImagePrompts, scanAssetsFolder } from "./engine/assets.ts";
import { listArtStyles, listDramaStyles, parseStyleSetFlags, usesDramaStyle } from "./styles.ts";
import { listPiperVoices, moveDataDir, resourcesView, runResource, RESOURCE_IDS } from "./resources.ts";
import type { FormatId, NarrativeMode, VisualEngine } from "./types.ts";

loadEnv();

const HELP = `shark-shorts-studio — idea → script → review → voice → pictures → video → quality gate → publish kit
Everything here is also in the app (npm run serve). Same engine, same results.

MAKE
  new <format> "<topic>" [--style <art>] [--drama-style <kind>] [--length <sec>] [--mode teaching|documentary|story] [--engine auto|scenes|film] [--skip-review] [--set key=value ...] [--notes "…"] [--assets <dir>] [--docs <dir>] [--preset <id>] [--tone <tone>] [--char "Name[:persona[:role[:kokoro]]]"] [--no-names] [--flat]
        formats: explainer · howto · stickman-doc · animated-story · mythic · drama
  styles [format]                       art styles (and drama styles) you can pick
  style <slug> <art-style> [--drama-style <kind>] [--set key=value ...] [--reset]   change look/options; only pictures/layout rebuild
  restyle <src> [<dest>] --style <art-style> [--set key=value ...] [--run]  clone script into a new styled project
  assets <slug> scan|import [<dir>] [--docs <dir>]  attach a media folder (images/GIFs/clips + .md guides) and match scenes
  run <slug> [--force] [--no-render] [--yes] [--llm <id>]    do everything that is out of date
  list                                                       your shorts and their progress

WRITE & IMPROVE
  script <slug>                         write (or rewrite) the script
  variants <slug> [--n 3]               write several versions, score them blind, rank them
  use <slug> <v1|v2|…>                  use one of the ranked versions
  review <slug>                         independent 100-point review with fixable issues
  polish <slug> [--rounds 4]            ratchet: keep an edit only if facts don't get worse AND it wins a blind A/B duel
  compare <slug> <revA> [revB]          blind A/B duel between two revisions (default revB = current)
  facts <slug> [--recheck]              every spoken sentence and its web fact-check status
  fix <slug> [--minor] [--apply]        propose edits for review issues (shows a diff; --apply saves it)
  revise <slug> "<instruction>" [--scene s2,s3] [--global] [--apply]
  cast <slug> [list|add|voice|tag|remove|play]  manage speaker characters, individual voices, and per-scene speaker tags
  history <slug>   |   restore <slug> <rev>

BUILD
  voice | visuals | compose | render | qa | meta <slug> [--force] [--yes]
  look <slug> [--n 2]                   diagram styles: grade every scene from real frames, redraw weak ones
  direct <slug> [--light | --dark]      (re)pick this video's art direction from its script (palette, fonts, motif)
  presenters                            on-screen presenters you can use (built-in characters + your images)
  presenter add <name> <image.png> | remove <name>
  presenter default <name|none> [--side left|right|auto] [--frequency rare|normal|often] [--prop laptop|tablet|clipboard|mug|none] [--no-vary]
  presenter <slug> <name|none|default>  this video's presenter (overrides the default)
  plan <slug>                           what is up to date, what will run, and why
  trace <slug> [node]                   follow a stale step back to the edit that caused it
  estimate <slug> [stage]               what paid services a run would use

STUDY & CHECK
  reference <slug> <video file>   then   benchmark <slug>      compare your pacing with a video you admire
  locks <slug>                          list continuity locks and where they're used
  eval [--format howto] [--limit 3]     score a fixed set of topics to catch prompt regressions
  pace [--speed 1.45] [--pause 0.3] [--tail 0.35] [--wps 2.0] [--text "…"] [--save | --reset]
                                        hear the narration pace on a sample sentence; --save makes it the default
  styles [list|show <id>|preview <id>|check|provenance] [--category c] [--tag t]   the style catalog
  outputs <slug>                        show rendered video, silent video, audio-only and SRT paths
  prompts <slug>                        save & print full-context copyable image prompts for every scene
  try look|draft <slug> [--style <id>]  a quick sample that changes nothing: a picture of scene 1, or a short draft
  status <slug>                         step-by-step checklist: what's ready and what's next
  next <slug>                           do the next thing the checklist asks for
  doctor                                check tools and AI/voice connections
  path [add|remove|status]              put the shark-shorts-studio-cli command on this computer's PATH (or take it off)
  resources                             list installed models, voices, browser, tools and data folder
  resources install|remove <id> [...]   manage kokoro-model, kokoro-voices, piper, piper-voices, browser, audio-pack
  resources piper [--lang xx] [--q txt] browse downloadable Piper voices
  resources data-dir <path> [--move]    point to (or move) the data folder
  serve [--lan]                         start the app server

Paid steps (ElevenLabs, OpenAI images) ask for --yes the first time they would run.
`;

const argv = process.argv.slice(2);
const { cmd, opts, setFlags, charFlags, pos } = parseArgv(argv);
if (typeof opts["--llm"] === "string" && opts["--llm"].trim()) {
  process.env.STUDIO_LLM = opts["--llm"].trim();
}
const force = !!opts["--force"], yes = !!opts["--yes"];

const fmtVal = (v: unknown) => (v === null || v === undefined ? "—" : String(v));
function printChanges(changes: Change[]) {
  if (!changes.length) return console.log("  (no changes)");
  for (const c of changes) {
    console.log(`  ${c.scene ? `scene ${c.scene} · ` : ""}${c.field}`);
    console.log(`    - ${fmtVal(c.from)}`);
    console.log(`    + ${fmtVal(c.to)}`);
  }
}

async function paidRun(slug: string, stage: string, o: { n?: number } = {}) {
  const pr = openProject(slug);
  try { guardPaid(pr, stage, { force, confirm: yes }); }
  catch (e) {
    if (e instanceof PaidConfirmRequired) {
      console.log("\nThis run will use paid services:");
      for (const i of e.estimate.items) console.log(`  • ${i.label}: ${i.count} (${i.detail})`);
      console.log("\nRe-run with --yes to continue.");
      process.exitCode = 3;
      return null;
    }
    throw e;
  }
  return runStage(pr, stage, { force, n: o.n });
}

/** The style catalog commands: styles list [--category c] [--tag t] | show <id> | preview <id> | check | provenance. */
async function styleCatalog(pos: string[], opts: Record<string, string | boolean>) {
  const sub = pos[0] ?? "list";
  const { listArtStyles, listCategories, validateCatalog, provenanceMarkdown } = await import("./styles.ts");
  if (sub === "check") { const p = validateCatalog(); console.log(p.length ? p.map(x => `✗ ${x}`).join("\n") : `✓ ${listArtStyles().length} styles: every one has a category and a licence record`); if (p.length) process.exitCode = 1; return; }
  if (sub === "provenance") { console.log(provenanceMarkdown()); return; }
  if (sub === "preview") {
    const id = pos[1];
    const s = id ? listArtStyles().find(x => x.id === id) : undefined;
    if (!s) { console.error(`No style "${id ?? ""}". Try: styles list`); process.exitCode = 1; return; }
    const { bundledStylePreviewVideoPath, stylePreviewVideoPath, stylePreviewPosterPath } = await import("./resources.ts");
    const vid = bundledStylePreviewVideoPath(s.id) ?? stylePreviewVideoPath(s.id), poster = stylePreviewPosterPath(s.id);
    if (vid) { console.log(vid); return; }
    if (poster) { console.log(`poster: ${poster}`); return; }
    console.log("No bundled preview available for this style.");
    process.exitCode = 1;
    return;
  }
  if (sub === "show") {
    const s = listArtStyles().find(x => x.id === pos[1]);
    if (!s) { console.error(`No style "${pos[1]}". Try: styles list`); process.exitCode = 1; return; }
    const c = s.catalog;
    console.log(`${s.label} (${s.id})\n  ${s.blurb}\n  category: ${c?.category} · pictures: ${c?.engine === "code" ? "drawn by code" : "you add or generate them (placeholder art until then)"}\n  suits: ${s.formats.join(", ")}\n  tags: ${c?.tags.join(", ")}\n  source: ${c?.source.origin}${c?.source.inspiredBy ? ` (${c.source.inspiredBy})` : ""} · ${c?.source.method} · licence: ${c?.source.licence}`);
    return;
  }
  const cats = listCategories(), want = opts["--category"] as string | undefined, tag = opts["--tag"] as string | undefined;
  for (const cat of cats) {
    const list = listArtStyles().filter(s => s.catalog?.category === cat.id && (!want || want === cat.id) && (!tag || s.catalog?.tags.includes(tag)));
    if (!list.length) continue;
    console.log(`\n${cat.label}`);
    for (const s of list) console.log(`  ${s.id.padEnd(18)} ${s.label}  [${s.catalog?.engine === "code" ? "drawn by code" : "needs pictures"}]`);
  }
  return;
}

async function main() {
  switch (cmd) {
    case "new": {
      const [format, ...topicParts] = pos;
      const topic = topicParts.join(" ").trim();
      if (!format || !topic) return console.log(HELP);
      const styleOptions = setFlags.length ? parseStyleSetFlags(setFlags) : undefined;
      const characters = charFlags.map(raw => {
        const [name = "", persona = "", role = "", kokoroVoice = ""] = raw.split(":");
        return {
          name: name.trim(),
          ...(persona.trim() ? { persona: persona.trim() } : {}),
          ...(role.trim() === "male" || role.trim() === "female" || role.trim() === "narrator" ? { role: role.trim() as "male" | "female" | "narrator" } : {}),
          ...(kokoroVoice.trim() ? { kokoroVoice: kokoroVoice.trim() } : {}),
        };
      }).filter(c => c.name);
      const presetId = typeof opts["--preset"] === "string" ? opts["--preset"].trim() : undefined;
      const dynamicTone = typeof opts["--tone"] === "string" ? opts["--tone"].trim() : undefined;
      const conversation = (opts["--no-names"] || opts["--flat"] || presetId || dynamicTone || characters.length)
        ? { addressByName: !opts["--no-names"], characterDepth: !opts["--flat"], ...(presetId ? { presetId } : {}), ...(dynamicTone ? { dynamicTone } : {}), ...(characters.length ? { characters } : {}) }
        : undefined;
      const durRaw = opts["--length"] ?? opts["--seconds"];
      const durationSeconds = typeof durRaw === "string" || typeof durRaw === "number" ? Number(durRaw) : undefined;
      const narrativeMode = typeof opts["--mode"] === "string" ? opts["--mode"] as NarrativeMode : undefined;
      const visualEngine = typeof opts["--engine"] === "string" ? opts["--engine"] as VisualEngine : undefined;
      const skipAutoReview = opts["--skip-review"] === true;
      const slug = createProject({
        format: format as FormatId, topic,
        notes: opts["--notes"] as string | undefined,
        style: opts["--style"] as string | undefined,
        styleOptions,
        dramaStyle: opts["--drama-style"] as string | undefined,
        durationSeconds,
        narrativeMode,
        visualEngine,
        skipAutoReview,
        assetsDir: opts["--assets"] as string | undefined,
        docsDir: opts["--docs"] as string | undefined,
        conversation,
      });
      const pr = openProject(slug);
      console.log(`created ${slug}\n  format: ${pr.format.label}\n  art style: ${pr.style?.label ?? "format default"}${pr.dramaStyle ? `\n  drama style: ${pr.dramaStyle.label}` : ""}\nnext: npm run run -- ${slug}`);
      return;
    }
    case "assets": {
      const [slug, sub = "scan", dirArg] = pos;
      if (!slug) return console.log("usage: assets <slug> scan|import [<dir>] [--docs <dir>]");
      const pr = openProject(slug);
      const brief = readJson<any>(pr.p("brief.json"));
      const dir = dirArg ?? brief.assetsDir;
      const docs = (opts["--docs"] as string | undefined) ?? brief.docsDir;
      if (!dir) return console.log("No media folder set. Pass <dir>: assets <slug> scan <dir>");
      if (sub === "import") {
        setMediaFolders(slug, { assetsDir: dir, ...(docs ? { docsDir: docs } : {}) });
        const scan = scanAssetsFolder(dir, docs, readScript(pr));
        const n = importProjectAssets(pr, scan.matches.map(m => ({ sceneId: m.sceneId, file: m.file })));
        console.log(`✓ imported ${n} matching file(s) from ${dir} (${scan.files.length} files, ${scan.guides.length} guide(s))`);
        return;
      }
      const scan = scanAssetsFolder(dir, docs, readScript(pr));
      console.log(`${scan.files.length} media file(s), ${scan.guides.length} markdown guide(s) in ${dir}`);
      for (const m of scan.matches) console.log(`  ${m.sceneId} ← ${m.name} (${m.kind}; ${m.reason})`);
      return;
    }
    case "pace": {
      const cfg = loadConfig();
      if (opts["--reset"]) { const p = savePace(null, loadConfig().providers.tts); console.log(`pace reset to the measured defaults: speed ${p.lengthScale} · pause ${p.sentencePause}s · tail ${p.sceneTail}s · ${p.wordsPerSecond} words/s budget`); return; }
      const want: Partial<Pace> = {};
      if (opts["--speed"]) want.lengthScale = Number(opts["--speed"]);
      if (opts["--pause"]) want.sentencePause = Number(opts["--pause"]);
      if (opts["--tail"]) want.sceneTail = Number(opts["--tail"]);
      if (opts["--wps"]) want.wordsPerSecond = Number(opts["--wps"]);
      const r = await previewPace(cfg, want, opts["--text"] as string | undefined);
      const out = ensureDir(join(WORK, "out"));
      const file = join(out, `pace-preview.${r.file.split(".").pop()}`);
      copyFileSync(r.file, file);
      console.log(`pace: speed ${r.pace.lengthScale} (phoneme length; higher = slower) · ${r.pace.sentencePause}s between sentences · ${r.pace.sceneTail}s after each scene`);
      console.log(`sample (${r.engine}): ${r.words} words in ${r.duration}s → ${r.wordsPerSecond} words/s as it would play in a video`);
      if (r.note) console.log(`note: ${r.note}`);
      console.log(`listen: ${file}`);
      if (opts["--save"]) { const p = savePace(r.pace, loadConfig().providers.tts); console.log(`saved as the default (script word budget: ${p.wordsPerSecond} words/s — set it with --wps; a full script runs a little faster than this short sample). Projects re-voice on their next run.`); }
      else console.log("not saved — add --save to make this the default");
      return;
    }
    case "styles": {
      if (["list", "show", "preview", "check", "provenance"].includes(pos[0] ?? "") || opts["--category"] || opts["--tag"]) return styleCatalog(pos, opts);
      const f = pos[0];
      console.log(`ART STYLES${f ? ` for ${f}` : ""}`);
      for (const s of listArtStyles(f)) console.log(`  ${s.id.padEnd(17)} ${s.label.padEnd(22)} ${s.blurb}\n  ${"".padEnd(17)} works with: ${s.formats.join(", ")}`);
      if (!f || usesDramaStyle(f)) {
        console.log("\nDRAMA STYLES (drama, mythic, animated-story)");
        for (const d of listDramaStyles()) console.log(`  ${d.id.padEnd(22)} ${d.label.padEnd(22)} ${d.blurb}`);
      }
      return;
    }
    case "style": {
      if (!pos[0] || (!pos[1] && !opts["--drama-style"] && !setFlags.length && !opts["--reset"])) return console.log("usage: style <slug> [<art-style>] [--drama-style <kind>] [--set key=value ...] [--reset]");
      const styleOptions = opts["--reset"] ? null : setFlags.length ? parseStyleSetFlags(setFlags) : undefined;
      setStyles(pos[0], { style: pos[1] && pos[1] !== "-" ? pos[1] : undefined, dramaStyle: opts["--drama-style"] as string | undefined, styleOptions });
      const pr = openProject(pos[0]);
      const p = plan(pr);
      console.log(`art style: ${pr.style?.label ?? "format default"}${pr.dramaStyle ? ` · drama style: ${pr.dramaStyle.label}` : ""}`);
      console.log(p.upToDate ? "nothing needs rebuilding" : `${p.stale.length} step(s) will rebuild: ${p.stale.slice(0, 8).join(", ")}${p.stale.length > 8 ? "…" : ""}`);
      if (pr.dramaStyle) console.log("the drama style affects writing: rewrite with `script <slug>` or `variants <slug>` to use it");
      return;
    }
    case "restyle": {
      const [src, dest] = pos;
      const art = (opts["--style"] as string | undefined) ?? (!dest ? undefined : undefined);
      if (!src || (!art && !opts["--drama-style"] && !setFlags.length)) return console.log("usage: restyle <srcSlug> [<destSlug>] --style <art-style> [--set key=value ...] [--run]");
      const styleOptions = setFlags.length ? parseStyleSetFlags(setFlags) : undefined;
      const slug = cloneProject(src, { slug: dest, style: art, dramaStyle: opts["--drama-style"] as string | undefined, styleOptions, resetOptions: !!opts["--reset"] });
      const pr = openProject(slug);
      console.log(`cloned ${src} → ${slug} (${pr.style?.label ?? "format default"})`);
      if (opts["--run"]) {
        const r = await paidRun(slug, opts["--no-render"] ? "draft" : "build");
        if (r && r.ok === false) process.exitCode = 2;
      } else {
        console.log(`next: npm run run -- ${slug}`);
      }
      return;
    }
    case "run": {
      const r = await paidRun(pos[0], opts["--no-render"] ? "draft" : "build");
      if (r && r.ok === false) process.exitCode = 2;
      return;
    }
    case "script": case "review": case "voice": case "visuals": case "compose": case "look": case "render": case "qa": case "meta": case "benchmark": {
      const r = await paidRun(pos[0], cmd);
      if (r && r.ok === false) process.exitCode = 2;
      return;
    }
    case "polish": { await paidRun(pos[0], "polish", { n: Number(opts["--rounds"]) || 4 }); return; }
    case "compare": {
      const { compareStage } = await import("./engine/stages.ts");
      if (!pos[1]) return console.log("usage: compare <slug> <revA> [revB]");
      await compareStage(openProject(pos[0]), Number(pos[1]), pos[2] ? Number(pos[2]) : undefined);
      return;
    }
    case "facts": {
      const { ensureLedger, factDebt } = await import("./engine/ledger.ts");
      const pr = openProject(pos[0]); const s = readScript(pr)!;
      const { ledger, web } = await ensureLedger(pr, s, { recheck: !!opts["--recheck"] });
      if (!web) console.log("(web checking unavailable: unchecked sentences stay unchecked)");
      const d = factDebt(s, ledger);
      const icon: Record<string, string> = { verified: "✓", none: "·", false: "✗", unverified: "?", unchecked: "…" };
      for (const i of d.items) console.log(`${icon[i.status]} ${String(i.scene ?? "").padEnd(4)} ${i.text}${i.status === "verified" ? `\n         ${ledger[i.key].sources[0]}` : i.basis && i.status !== "none" ? `\n         ${i.basis}` : ""}`);
      console.log(`\nfact debt: ${d.total} (${d.false} false, ${d.unverified} unverified, ${d.unchecked} unchecked)`);
      return;
    }
    case "variants": { await paidRun(pos[0], "variants", { n: Number(opts["--n"]) || 3 }); return; }
    case "use": {
      const r = applyVariant(openProject(pos[0]), pos[1]);
      console.log(`using ${pos[1]} → revision ${r.rev}`);
      printChanges(r.changes);
      return;
    }
    case "revise": {
      const pr = openProject(pos[0]);
      const instruction = pos.slice(1).join(" ").trim();
      if (!instruction) return console.log('usage: revise <slug> "<instruction>" [--scene s2,s3] [--global] [--apply]');
      const scenes = typeof opts["--scene"] === "string" ? (opts["--scene"] as string).split(",").map(s => s.trim()).filter(Boolean) : [];
      const p = await reviseScript(pr, readScript(pr)!, { instruction, scenes, allowGlobal: !!opts["--global"] });
      console.log(`proposal via ${p.provider}${p.repaired ? " (self-repaired)" : ""}:`);
      printChanges(p.changes);
      for (const w of p.warnings) console.log(`  ! ${w}`);
      if (p.reverted.length) console.log(`  kept unchanged (out of scope): ${p.reverted.join(", ")}`);
      if (opts["--apply"] && p.changes.length) { const r = applyProposal(pr, p, `AI edit: ${instruction.slice(0, 80)}`); console.log(`applied → revision ${r.rev}`); }
      else if (p.changes.length) console.log("\nnot saved. add --apply to keep it.");
      return;
    }
    case "fix": {
      const pr = openProject(pos[0]);
      const p = await proposeFixes(pr, opts["--minor"] ? "minor" : "major");
      if (!p) return console.log("nothing to fix: the review found no major issues.");
      console.log(`proposed fixes via ${p.provider}:`);
      printChanges(p.changes);
      for (const w of p.warnings) console.log(`  ! ${w}`);
      if (opts["--apply"] && p.changes.length) { const r = applyProposal(pr, p, "AI fixes from review"); console.log(`applied → revision ${r.rev}. run \`review\` again to re-score.`); }
      else console.log("\nnot saved. add --apply to keep it.");
      return;
    }
    case "try": {   // a quick preview that changes nothing in the project: try look <slug> [--style id], try draft <slug>
      const [what, slug] = pos;
      if (!["look", "draft"].includes(what) || !slug) return console.log("Usage: try look|draft <slug> [--style <look>] [--scenes <n>]");
      const { makePreview } = await import("./engine/preview.ts");
      const r = await makePreview(slug, { kind: what as "look" | "draft", style: opts["--style"] as string | undefined, scenes: opts["--scenes"] ? Number(opts["--scenes"]) : undefined });
      console.log(`${r.cached ? "(already made) " : ""}${r.file}`);
      return;
    }
    case "outputs": {
      if (!pos[0]) return console.log("usage: outputs <slug>");
      const pr = openProject(pos[0]);
      const files = [
        ["video", pr.p("out", `${pr.slug}.mp4`)],
        ["silent", pr.p("out", `${pr.slug}.silent.mp4`)],
        ["audio", pr.p("out", `${pr.slug}.audio.m4a`)],
        ["captions", pr.p("out", `${pr.slug}.srt`)],
        ["prompts", pr.p("out", "image-prompts.md")],
        ["publish", pr.p("out", "publish.md")],
      ];
      for (const [label, fp] of files) console.log(`  ${existsSync(fp) ? "✓" : "·"} ${label.padEnd(10)} ${existsSync(fp) ? fp : "not built yet"}`);
      return;
    }
    case "prompts": {
      if (!pos[0]) return console.log("usage: prompts <slug>");
      const pr = openProject(pos[0]);
      const s = readScript(pr);
      if (!s) throw new Error("Write the script first.");
      const fp = saveImagePrompts(pr, s);
      console.log(fp ? `✓ saved full-context scene prompts → ${fp}` : "No scenes to export.");
      return;
    }
    case "status": {   // the same step-by-step checklist the app shows
      const c = checklistFor(openProject(pos[0]));
      const mark = (s: string) => s === "ready" ? "✓" : s === "blocked" ? "✗" : s === "attention" ? "!" : "○";
      for (const s of c.steps) {
        console.log(`\nStep ${s.number} of 5 · ${s.title}  ${s.ready ? "✓ ready" : s.id === c.current ? "← you are here" : ""}`);
        if (s.id === c.current || s.ready) console.log(`  ${s.goal}`);
        for (const i of s.items) console.log(`  ${mark(i.status)} ${i.label}${i.detail ? ` — ${i.detail}` : ""}${i.status !== "ready" && i.fix ? `   → ${i.fix.label}` : ""}`);
      }
      const cur = c.steps.find(s => s.id === c.current)!;
      console.log(c.allDone ? "\nAll steps are ready. Your video is ready to post." : `\nNext: ${cur.next.label}${cur.next.because ? ` (${cur.next.because})` : ""}\n  run: shark-shorts-studio-cli next ${pos[0]}`);
      return;
    }
    case "next": {   // do the next thing the checklist asks for, or say what is in the way
      const slug = pos[0];
      const c = checklistFor(openProject(slug));
      const cur = c.steps.find(s => s.id === c.current)!;
      if (c.allDone) return console.log("Everything is ready. Nothing left to do.");
      if (cur.next.kind === "run") { console.log(`${cur.next.label}…`); const r = await paidRun(slug, cur.next.stage!); if (r && r.ok === false) process.exitCode = 2; return; }
      if (cur.next.kind === "install-voice") return console.log(`${cur.next.because ?? "The voice isn't installed."}\n  run: shark-shorts-studio-cli resources install kokoro`);
      console.log(`${cur.next.label}${cur.next.because ? `\n  ${cur.next.because}` : ""}\n  See the full list: shark-shorts-studio-cli status ${slug}`);
      return;
    }
    case "plan": {
      const p = plan(openProject(pos[0]));
      for (const n of p.nodes) console.log(`${n.status.padEnd(8)} ${n.label.padEnd(26)} ${n.reasons[0] ?? ""}`);
      console.log(p.upToDate ? "\neverything is up to date" : `\n${p.stale.length} step(s) will run`);
      return;
    }
    case "trace": {
      const pr = openProject(pos[0]);
      for (const t of backtrace(plan(pr), pos[1] ?? "render")) console.log(`${t.status.padEnd(8)} ${t.label.padEnd(26)} ${t.reasons.join(" ")}`);
      return;
    }
    case "estimate": {
      const { estimate } = await import("./engine/estimate.ts");
      const e = estimate(openProject(pos[0]), pos[1] ?? "build", force);
      if (!e.items.length) return console.log("no paid services would be used.");
      for (const i of e.items) console.log(`• ${i.label}: ${i.count} (${i.detail})`);
      for (const p of e.prompts) console.log(`  ${p.scene}: ${p.prompt.slice(0, 110)}…`);
      return;
    }
    case "history": { for (const r of listHistory(openProject(pos[0]))) console.log(`#${r.rev}  ${r.at}  ${r.reason}`); return; }
    case "restore": { const r = restoreRevision(openProject(pos[0]), Number(pos[1])); console.log(`restored → revision ${r.rev}`); printChanges(r.changes); return; }
    case "direct": {
      if (!pos[0]) return console.log("usage: direct <slug> [--light | --dark]");
      const pr = openProject(pos[0]);
      const d = await directStage(pr, { force: true, mode: opts["--light"] ? "light" : opts["--dark"] ? "dark" : undefined });
      console.log(`art direction: ${d.concept}\n  ${d.mode} · ground ${d.palette.ground} · ink ${d.palette.ink} · accent ${d.palette.accent} · secondary ${d.palette.accent2}\n  fonts: captions ${d.fonts.caption} · values ${d.fonts.value} · labels ${d.fonts.label} · ${d.captionStyle} · motif ${d.motif}${d.repairs ? `\n  contrast repairs: ${d.repairs.join("; ")}` : ""}`);
      const p = plan(pr);
      console.log(p.upToDate ? "nothing needs rebuilding" : `${p.stale.length} step(s) will rebuild — run: npm run run -- ${pr.slug}`);
      return;
    }
    case "presenters": {
      const cfg = loadConfig();
      console.log(`default: ${cfg.presenter?.id ?? "none"} (side ${cfg.presenter?.side ?? "auto"}, ${cfg.presenter?.frequency ?? "normal"}${cfg.presenter?.vary === false ? ", same look every video" : ", look varies per video"})`);
      for (const p of listPresenters()) console.log(`  ${p.id.padEnd(12)} ${p.kind.padEnd(10)} ${p.label} — ${p.blurb}`);
      console.log("\npreview a character: npm run -s studio -- presenter preview <name>  (writes out/presenter-<name>.svg)");
      return;
    }
    case "presenter": {
      const [a, b, c] = pos;
      if (a === "add") { if (!b || !c) return console.log("usage: presenter add <name> <image.png>"); addPresenter(b, readFileSync(c), extname(c)); return console.log(`added presenter "${b}". Use it: presenter default ${b}`); }
      if (a === "remove") { removePresenter(b); return console.log(`removed "${b}"`); }
      if (a === "preview") { const svg = presenterPreviewSvg(b ?? "", "preview"); if (!svg) return console.log("built-in characters only: " + listPresenters().filter(p => p.kind === "character").map(p => p.id).join(", ")); const f = join(ensureDir(join(WORK, "out")), `presenter-${b}.svg`); writeFileSync(f, svg); return console.log(f); }
      if (a === "default") {
        if (!b) return console.log("usage: presenter default <name|none> [--side …] [--frequency …] [--prop …] [--no-vary]");
        if (b !== "none" && !listPresenters().some(p => p.id === b)) return console.log(`no presenter "${b}" — see: presenters`);
        const f = join(WORK, "config", "studio.local.json"), cur = existsSync(f) ? readJson<any>(f) : {};
        cur.presenter = cleanPresenter({ id: b, side: opts["--side"], frequency: opts["--frequency"], prop: opts["--prop"], ...(opts["--no-vary"] ? { vary: false } : {}) }, cleanPresenter(cur.presenter));
        writeJson(f, cur);
        return console.log(`default presenter: ${cur.presenter.id} · side ${cur.presenter.side} · ${cur.presenter.frequency}${cur.presenter.prop ? ` · prop ${cur.presenter.prop}` : ""}${cur.presenter.vary ? " · varies per video" : ""}`);
      }
      if (!a || !b) return console.log("usage: presenter <slug> <name|none|default>");
      const pr = openProject(a);
      const brief = readJson<any>(pr.p("brief.json"));
      if (b === "default") delete brief.presenter; else if (b === "none") brief.presenter = "none";
      else { if (!listPresenters().some(p => p.id === b)) return console.log(`no presenter "${b}" — see: presenters`); brief.presenter = cleanPresenter({ id: b, side: opts["--side"], frequency: opts["--frequency"], prop: opts["--prop"] }, cleanPresenter(pr.config.presenter)); }
      writeJson(pr.p("brief.json"), brief);
      const now = presenterFor(openProject(a));
      console.log(now ? `presenter: ${now.def.label} · ${now.look.side} · ${now.look.prop}` : "presenter: none");
      const p = plan(openProject(a));
      console.log(p.upToDate ? "nothing needs rebuilding" : `${p.stale.length} step(s) will rebuild: ${p.stale.slice(0, 8).join(", ")}${p.stale.length > 8 ? "…" : ""}`);
      return;
    }
    case "cast": {
      const [slug, sub = "list", a, b, ...rest] = pos;
      if (!slug) return console.log("usage: cast <slug> [list | add <id> <Name> | voice <id> <voiceId> | tag <sceneId> <speaker> [text] | remove <id> | play <id>]");
      const pr = openProject(slug);
      const s = readScript(pr);
      if (!s) throw new Error("Write a script first (`script <slug>`).");
      const next = JSON.parse(JSON.stringify(s)) as typeof s;
      next.cast = next.cast ? [...next.cast] : [];
      if (sub === "list") {
        if (!next.cast.length) console.log("no characters declared yet. Add one: cast " + slug + " add max Max --role male --voice am_adam");
        for (const c of next.cast) {
          const lineCount = next.scenes.reduce((acc, sc) => acc + (sc.lines ?? []).filter(l => l.speaker === c.id).length, 0);
          const scenes = next.scenes.filter(sc => (sc.lines ?? []).some(l => l.speaker === c.id)).map(sc => sc.id);
          console.log(`${c.id.padEnd(12)} ${c.name.padEnd(14)} role=${c.voice.padEnd(8)} voice=${c.kokoroVoice ?? c.piperModel ?? "(default)"} · ${lineCount} line(s) in ${scenes.join(", ") || "(none)"}`);
        }
        console.log("");
        for (const sc of next.scenes) {
          if (sc.lines?.length) {
            console.log(`${sc.id.padEnd(5)} ${sc.lines.map((l, idx) => `${idx + 1}:[${l.speaker}] ${l.text}`).join(" | ")}`);
          } else {
            console.log(`${sc.id.padEnd(5)} [narrator] ${sc.narration}`);
          }
        }
        return;
      }
      if (sub === "add") {
        if (!a) return console.log("usage: cast <slug> add <id> <Name> [--role male|female|narrator] [--voice <kokoroVoice>] [--piper <model>]");
        const role = (opts["--role"] as "male" | "female" | "narrator" | undefined) ?? "male";
        const idx = next.cast.findIndex(c => c.id === a);
        const member = {
          id: a, name: b || a, voice: role,
          ...(typeof opts["--voice"] === "string" ? { kokoroVoice: opts["--voice"] } : idx >= 0 && next.cast[idx].kokoroVoice ? { kokoroVoice: next.cast[idx].kokoroVoice } : {}),
          ...(typeof opts["--piper"] === "string" ? { piperModel: opts["--piper"] } : idx >= 0 && next.cast[idx].piperModel ? { piperModel: next.cast[idx].piperModel } : {}),
        };
        if (idx >= 0) next.cast[idx] = member; else next.cast.push(member);
        const res = commitScript(pr, next, `cast add ${a}`);
        console.log(`✓ speaker "${a}" (${member.name}, ${member.voice}${member.kokoroVoice ? `, ${member.kokoroVoice}` : ""})${res.rev ? ` → rev ${res.rev}` : ""}`);
        return;
      }
      if (sub === "voice") {
        if (!a || (!b && !opts["--role"] && !opts["--piper"])) return console.log("usage: cast <slug> voice <speakerId> <kokoroVoiceId> [--role male|female|narrator] [--piper <model>]");
        const c = next.cast.find(x => x.id === a);
        if (!c) throw new Error(`No speaker "${a}" in cast. Add with: cast ${slug} add ${a} "${a}"`);
        if (b) { if (b === "default") delete c.kokoroVoice; else c.kokoroVoice = b; }
        if (typeof opts["--role"] === "string") c.voice = opts["--role"] as "male" | "female" | "narrator";
        if (typeof opts["--piper"] === "string") { if (opts["--piper"] === "default") delete c.piperModel; else c.piperModel = opts["--piper"]; }
        const res = commitScript(pr, next, `cast voice ${a} -> ${b ?? opts["--piper"] ?? opts["--role"]}`);
        const p = plan(pr);
        console.log(`✓ updated ${a}: role=${c.voice} voice=${c.kokoroVoice ?? c.piperModel ?? "default"}${res.rev ? ` → rev ${res.rev}` : ""}`);
        console.log(p.upToDate ? "no scenes need re-voicing" : `${p.stale.filter(n => n.startsWith("Voice")).length} scene(s) queued to re-voice`);
        return;
      }
      if (sub === "remove") {
        if (!a) return console.log("usage: cast <slug> remove <speakerId>");
        next.cast = next.cast.filter(c => c.id !== a);
        for (const sc of next.scenes) if (sc.lines) sc.lines = sc.lines.map(l => l.speaker === a ? { ...l, speaker: "narrator" } : l);
        const res = commitScript(pr, next, `cast remove ${a}`);
        console.log(`✓ removed "${a}" (lines reassigned to narrator)${res.rev ? ` → rev ${res.rev}` : ""}`);
        return;
      }
      if (sub === "tag") {
        const sceneId = a, speaker = b, lineText = rest.join(" ").trim();
        if (!sceneId || !speaker) return console.log("usage: cast <slug> tag <sceneId> <speaker> [text] [--line <1-based-idx>] [--replace]");
        const sc = next.scenes.find(x => x.id === sceneId);
        if (!sc) throw new Error(`No scene "${sceneId}".`);
        if (speaker !== "narrator" && !next.cast.some(c => c.id === speaker)) {
          next.cast.push({ id: speaker, name: speaker[0].toUpperCase() + speaker.slice(1), voice: "male" });
          console.log(`  + auto-added cast member "${speaker}"`);
        }
        sc.lines = sc.lines ? [...sc.lines] : [];
        if (opts["--line"]) {
          const idx = Number(opts["--line"]) - 1;
          if (!Number.isInteger(idx) || idx < 0 || idx >= Math.max(1, sc.lines.length)) throw new Error(`Line #${opts["--line"]} out of range.`);
          if (!sc.lines.length) sc.lines.push({ speaker, text: sc.narration });
          else sc.lines[idx] = { speaker, text: lineText || sc.lines[idx].text };
        } else if (lineText) {
          if (opts["--replace"] || !sc.lines.length) sc.lines = [{ speaker, text: lineText }];
          else sc.lines.push({ speaker, text: lineText });
        } else {
          if (!sc.lines.length) sc.lines = [{ speaker, text: sc.narration }];
          else sc.lines = sc.lines.map(l => ({ ...l, speaker }));
        }
        sc.narration = sc.lines.map(l => l.text.trim()).join(" ");
        const res = commitScript(pr, next, `cast tag ${sceneId} (${speaker})`);
        console.log(`✓ ${sceneId} tagged → ${sc.lines.map((l, idx) => `${idx + 1}:[${l.speaker}] "${l.text}"`).join(" | ")}${res.rev ? ` (rev ${res.rev})` : ""}`);
        return;
      }
      if (sub === "play") {
        if (!a) return console.log("usage: cast <slug> play <speakerId> [--text \"...\"]");
        const { voiceFor } = await import("./pipeline/voice.ts");
        const cfg = { ...pr.config };
        const vf = voiceFor(pr, s, a);
        const sample = (opts["--text"] as string | undefined) ?? s.scenes.flatMap(sc => sc.lines ?? []).find(l => l.speaker === a)?.text ?? `Hi, I am ${a}.`;
        const r = await previewPace(cfg, {}, sample, cfg.providers.tts === "piper" ? vf.piperModel : vf.kokoroVoice);
        console.log(`sample "${a}" (${vf.kokoroVoice ?? vf.piperModel ?? cfg.providers.tts}): ${r.duration}s\n  file: ${r.file}`);
        return;
      }
      return console.log("usage: cast <slug> [list | add | voice | tag | remove | play]");
    }
    case "locks": {
      const pr = openProject(pos[0]); const s = readScript(pr);
      if (!s?.locks?.length) return console.log("no continuity locks. Locks keep a character/place looking identical across scenes. Ask for them with: revise <slug> \"add continuity locks for every recurring character\" --global --apply");
      for (const l of s.locks) {
        const used = s.scenes.filter(sc => sc.visual.uses?.includes(l.id)).map(sc => sc.id);
        console.log(`${l.id.padEnd(12)} ${l.label.padEnd(14)} used in: ${used.join(", ") || "(none)"}\n             ${l.phrase}`);
      }
      return;
    }
    case "reference": {
      const pr = openProject(pos[0]);
      if (!pos[1] || !existsSync(pos[1])) throw new Error("usage: reference <slug> <video file>");
      mkdirSync(dirname(referencePath(pr)), { recursive: true });
      copyFileSync(pos[1], referencePath(pr));
      console.log(`reference saved. run: benchmark ${pos[0]}`);
      return;
    }
    case "eval": { await runEval({ format: typeof opts["--format"] === "string" ? (opts["--format"] as string) : undefined, limit: Number(opts["--limit"]) || undefined }); return; }
    case "list": {
      const base = join(WORK, "projects");
      if (!existsSync(base)) return;
      for (const s of readdirSync(base).filter(n => existsSync(join(base, n, "brief.json")))) {
        const has = (f: string) => existsSync(join(base, s, f)) ? "✓" : "·";
        const rv = loadReview(openProject(s));
        console.log(`${s.padEnd(48)} script${has("script.json")} review${rv ? (rv.fresh ? rv.total : `(${rv.total} old)`) : "·"} voice${has("timing.json")} video${has(`out/${s}.mp4`)} qa${has("qa.json")}`);
      }
      return;
    }
    case "path": {   // add/remove the shark-shorts-studio-cli command on this computer's PATH
      const sub = pos[0] ?? "status";
      try {
        const s = sub === "add" ? cliInstall() : sub === "remove" ? cliRemove() : cliStatus();
        console.log(s.available ? `${CLI_NAME}: ${s.detail}` : `not available here: ${s.reason}`);
      } catch (e: any) { console.error(`✗ ${e.message}`); process.exitCode = 1; }
      return;
    }
    case "doctor": {
      const d = runDoctor();
      for (const c of d.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.label}${!c.ok && c.hint ? `  → ${c.hint}` : ""}`);
      console.log(`\nllm=${d.resolved.llm} tts=${d.resolved.tts} image=${d.resolved.image} · ${d.ready ? "ready for real videos" : "dry-run only until the ✗ items are fixed"}`);
      return;
    }
    case "resources": {
      const sub = pos[0] ?? "list";
      if (sub === "list") {
        const v = resourcesView();
        console.log(`data folder: ${v.dataDir} (${v.dataSizeMB} MB used${v.freeGB !== null ? `, ${v.freeGB} GB free` : ""})\n`);
        for (const it of v.items) {
          const mark = it.status === "installed" ? "✓" : it.status === "missing" ? "·" : "ℹ";
          console.log(`${mark} ${it.id.padEnd(15)} ${it.title}${it.detail ? ` — ${it.detail}` : ""} [${it.license}; monetize: ${it.commercial}]`);
        }
        return;
      }
      if (sub === "piper") {
        const list = await listPiperVoices({ family: typeof opts["--lang"] === "string" ? opts["--lang"] : undefined, q: typeof opts["--q"] === "string" ? opts["--q"] : undefined });
        for (const v of list.slice(0, 40)) console.log(`${v.installed ? "✓" : "·"} ${v.key.padEnd(32)} ${v.language.padEnd(28)} ${v.quality.padEnd(7)} ${v.sizeMB} MB`);
        if (list.length > 40) console.log(`… ${list.length - 40} more (narrow with --lang or --q)`);
        return;
      }
      if (sub === "data-dir") {
        if (!pos[1]) return console.log("usage: resources data-dir <path> [--move]");
        await moveDataDir(pos[1], !!opts["--move"]);
        return;
      }
      if (sub === "install" || sub === "remove") {
        const id = pos[1];
        if (!id || !RESOURCE_IDS.includes(id)) return console.log(`usage: resources ${sub} <${RESOURCE_IDS.join("|")}> [--variant full|small] [--pack es,fr] [--key <voice>]`);
        const packArg = typeof opts["--pack"] === "string" ? opts["--pack"] : undefined;
        await runResource(sub, id, {
          variant: typeof opts["--variant"] === "string" ? opts["--variant"] : undefined,
          pack: packArg,
          packs: packArg ? packArg.split(",").map(s => s.trim()).filter(Boolean) : undefined,
          key: typeof opts["--key"] === "string" ? opts["--key"] : pos[2],
        });
        return;
      }
      return console.log("usage: resources [list | install <id> | remove <id> | piper | data-dir <path>]");
    }
    case "serve": { await import("./server.ts"); return; }
    default: console.log(HELP);
  }
}

main().catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
export { STAGES, readJson, commitScript };
