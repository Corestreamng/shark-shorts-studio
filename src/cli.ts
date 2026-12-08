import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { ROOT, loadEnv, readJson, slugify, writeJson, ensureDir } from "./lib/util.ts";
import { loadFormat, openProject } from "./project.ts";
import { runDoctor } from "./lib/doctor.ts";
import { plan, backtrace, readScript } from "./engine/graph.ts";
import { listHistory, restoreRevision, commitScript, type Change } from "./engine/history.ts";
import { reviseScript } from "./engine/revise.ts";
import { PaidConfirmRequired, STAGES, applyProposal, guardPaid, proposeFixes, runStage } from "./engine/stages.ts";
import { applyVariant, listVariants } from "./engine/variants.ts";
import { loadReview } from "./engine/review.ts";
import { referencePath } from "./engine/benchmark.ts";
import { runEval } from "./eval.ts";
import { createProject, setStyles } from "./engine/brief.ts";
import { listArtStyles, listDramaStyles, usesDramaStyle } from "./styles.ts";
import type { FormatId } from "./types.ts";

loadEnv();

const HELP = `shorts-studio — idea → script → review → voice → pictures → video → quality gate → publish kit
Everything here is also in the app (npm run serve). Same engine, same results.

MAKE
  new <format> "<topic>" [--style <art>] [--drama-style <kind>] [--notes "…"]
        formats: explainer · howto · stickman-doc · animated-story · mythic · drama
  styles [format]                       art styles (and drama styles) you can pick
  style <slug> <art-style> [--drama-style <kind>]   change the look; only pictures/layout rebuild
  run <slug> [--force] [--no-render] [--yes]                 do everything that is out of date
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
  history <slug>   |   restore <slug> <rev>

BUILD
  voice | visuals | compose | render | qa | meta <slug> [--force] [--yes]
  look <slug> [--n 2]                   diagram styles: grade every scene from real frames, redraw weak ones
  plan <slug>                           what is up to date, what will run, and why
  trace <slug> [node]                   follow a stale step back to the edit that caused it
  estimate <slug> [stage]               what paid services a run would use

STUDY & CHECK
  reference <slug> <video file>   then   benchmark <slug>      compare your pacing with a video you admire
  locks <slug>                          list continuity locks and where they're used
  eval [--format howto] [--limit 3]     score a fixed set of topics to catch prompt regressions
  doctor                                check tools and AI/voice connections
  serve [--lan]                         start the app server

Paid steps (ElevenLabs, OpenAI images) ask for --yes the first time they would run.
`;

const argv = process.argv.slice(2);
const cmd = argv[0];
const VALUE_FLAGS = new Set(["--notes", "--scene", "--n", "--rounds", "--format", "--limit", "--style", "--drama-style"]);
const opts: Record<string, string | true> = {};
const pos: string[] = [];
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) { if (VALUE_FLAGS.has(a)) opts[a] = argv[++i] ?? ""; else opts[a] = true; } else pos.push(a);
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

async function main() {
  switch (cmd) {
    case "new": {
      const [format, ...topicParts] = pos;
      const topic = topicParts.join(" ").trim();
      if (!format || !topic) return console.log(HELP);
      const slug = createProject({ format: format as FormatId, topic, notes: opts["--notes"] as string | undefined, style: opts["--style"] as string | undefined, dramaStyle: opts["--drama-style"] as string | undefined });
      const pr = openProject(slug);
      console.log(`created ${slug}\n  format: ${pr.format.label}\n  art style: ${pr.style?.label ?? "format default"}${pr.dramaStyle ? `\n  drama style: ${pr.dramaStyle.label}` : ""}\nnext: npm run run -- ${slug}`);
      return;
    }
    case "styles": {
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
      if (!pos[0] || (!pos[1] && !opts["--drama-style"])) return console.log("usage: style <slug> <art-style> [--drama-style <kind>]");
      setStyles(pos[0], { style: pos[1], dramaStyle: opts["--drama-style"] as string | undefined });
      const pr = openProject(pos[0]);
      const p = plan(pr);
      console.log(`art style: ${pr.style?.label ?? "format default"}${pr.dramaStyle ? ` · drama style: ${pr.dramaStyle.label}` : ""}`);
      console.log(p.upToDate ? "nothing needs rebuilding" : `${p.stale.length} step(s) will rebuild: ${p.stale.slice(0, 8).join(", ")}${p.stale.length > 8 ? "…" : ""}`);
      if (pr.dramaStyle) console.log("the drama style affects writing: rewrite with `script <slug>` or `variants <slug>` to use it");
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
      const base = join(ROOT, "projects");
      for (const s of readdirSync(base).filter(n => existsSync(join(base, n, "brief.json")))) {
        const has = (f: string) => existsSync(join(base, s, f)) ? "✓" : "·";
        const rv = loadReview(openProject(s));
        console.log(`${s.padEnd(48)} script${has("script.json")} review${rv ? (rv.fresh ? rv.total : `(${rv.total} old)`) : "·"} voice${has("timing.json")} video${has(`out/${s}.mp4`)} qa${has("qa.json")}`);
      }
      return;
    }
    case "doctor": {
      const d = runDoctor();
      for (const c of d.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.label}${!c.ok && c.hint ? `  → ${c.hint}` : ""}`);
      console.log(`\nllm=${d.resolved.llm} tts=${d.resolved.tts} image=${d.resolved.image} · ${d.ready ? "ready for real videos" : "dry-run only until the ✗ items are fixed"}`);
      return;
    }
    case "serve": { await import("./server.ts"); return; }
    default: console.log(HELP);
  }
}

main().catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
export { STAGES, readJson, commitScript };
