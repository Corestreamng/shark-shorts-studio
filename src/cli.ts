import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, hasBin, loadEnv, log, readJson, slugify, writeJson, ensureDir } from "./lib/util.ts";
import { loadConfig, loadFormat, openProject } from "./project.ts";
import { runDoctor } from "./lib/doctor.ts";
import { build } from "./engine/build.ts";
import { plan, backtrace } from "./engine/graph.ts";
import { listHistory, restoreRevision } from "./engine/history.ts";
import { scriptStage } from "./pipeline/script.ts";
import { voiceStage } from "./pipeline/voice.ts";
import { visualsStage } from "./pipeline/visuals.ts";
import { composeStage } from "./pipeline/compose.ts";
import { renderStage } from "./pipeline/render.ts";
import { qaStage } from "./pipeline/qa.ts";
import { metaStage } from "./pipeline/meta.ts";
import type { FormatId } from "./types.ts";

loadEnv();

const HELP = `shorts-studio — script → voice → visuals → HyperFrames → MP4 → QA → publish kit

  npm run new -- <howto|animated-story|mythic> "<topic>" [--notes "..."]   create a project
  npm run run -- <slug> [--force] [--no-render]        run every stage
  npm run studio -- <stage> <slug> [--force]           stage: script|voice|visuals|compose|render|qa|meta
  npm run studio -- plan <slug>                        what is fresh / stale and why
  npm run studio -- trace <slug> [node]                backtrace a node to the edits that made it stale
  npm run studio -- history <slug> | restore <slug> <rev>   script revisions
  npm run studio -- list                               list projects and their progress
  npm run doctor                                       check the toolchain and providers
`;

const [cmd, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter(a => a.startsWith("--")));
const pos = rest.filter(a => !a.startsWith("--"));
const notesIdx = rest.indexOf("--notes");
const notes = notesIdx >= 0 ? rest[notesIdx + 1] : undefined;
const force = flags.has("--force");

async function main() {
  switch (cmd) {
    case "new": {
      const [format, ...topicParts] = pos.filter(p => p !== notes);
      const topic = topicParts.join(" ").trim();
      if (!format || !topic) return console.log(HELP);
      loadFormat(format as FormatId); // validates
      const slug = `${new Date().toISOString().slice(0, 10)}-${slugify(topic)}`;
      const dir = join(ROOT, "projects", slug);
      if (existsSync(dir)) throw new Error(`${slug} already exists`);
      ensureDir(dir);
      writeJson(join(dir, "brief.json"), { format, topic, notes, createdAt: new Date().toISOString() });
      log.ok(`created projects/${slug}`);
      console.log(`next: npm run run -- ${slug}`);
      return;
    }
    case "run": {
      const r = await build(openProject(pos[0]), { force, noRender: flags.has("--no-render") });
      if (!r.ok) process.exitCode = 2;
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
    case "history": { for (const r of listHistory(openProject(pos[0]))) console.log(`#${r.rev}  ${r.at}  ${r.reason}`); return; }
    case "restore": { const r = restoreRevision(openProject(pos[0]), Number(pos[1])); console.log(`restored → revision ${r.rev}; ${r.changes.length} field(s) changed`); return; }
    case "script": return scriptStage(openProject(pos[0]), force);
    case "voice": return voiceStage(openProject(pos[0]), force);
    case "visuals": return visualsStage(openProject(pos[0]), force);
    case "compose": return composeStage(openProject(pos[0]), force);
    case "render": return renderStage(openProject(pos[0]), force);
    case "qa": { if (!qaStage(openProject(pos[0]), force)) process.exitCode = 2; return; }
    case "meta": return metaStage(openProject(pos[0]), force);
    case "list": {
      const base = join(ROOT, "projects");
      for (const s of readdirSync(base).filter(n => existsSync(join(base, n, "brief.json")))) {
        const has = (f: string) => existsSync(join(base, s, f)) ? "✓" : "·";
        console.log(`${s.padEnd(48)} script${has("script.json")} voice${has("timing.json")} compose${has("video/index.html")} render${has(`out/${s}.mp4`)} qa${has("qa.json")}`);
      }
      return;
    }
    case "doctor": return doctor();
    default: console.log(HELP);
  }
}

function doctor() {
  const d = runDoctor();
  for (const c of d.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.label}${!c.ok && c.hint ? `  → ${c.hint}` : ""}`);
  console.log(`\nllm=${d.resolved.llm} tts=${d.resolved.tts} image=${d.resolved.image} · ${d.ready ? "ready to publish-quality runs" : "dry-run only until the ✗ items are fixed"}`);
}

main().catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
