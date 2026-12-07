import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, hasBin, loadEnv, log, readJson, slugify, writeJson, ensureDir } from "./lib/util.ts";
import { loadConfig, loadFormat, openProject } from "./project.ts";
import { resolveLlm } from "./providers/llm.ts";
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
      const pr = openProject(pos[0]);
      await scriptStage(pr, force);
      await voiceStage(pr, force);
      await visualsStage(pr, force);
      composeStage(pr);
      if (!flags.has("--no-render")) { renderStage(pr); const ok = qaStage(pr); metaStage(pr); if (!ok) process.exitCode = 2; }
      return;
    }
    case "script": return scriptStage(openProject(pos[0]), force);
    case "voice": return voiceStage(openProject(pos[0]), force);
    case "visuals": return visualsStage(openProject(pos[0]), force);
    case "compose": return composeStage(openProject(pos[0]));
    case "render": return renderStage(openProject(pos[0]));
    case "qa": { if (!qaStage(openProject(pos[0]))) process.exitCode = 2; return; }
    case "meta": return metaStage(openProject(pos[0]));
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
  const cfg = loadConfig();
  const row = (ok: boolean, name: string, hint = "") => console.log(`${ok ? "✓" : "✗"} ${name}${!ok && hint ? `  → ${hint}` : ""}`);
  row(hasBin("ffmpeg") && hasBin("ffprobe"), "ffmpeg + ffprobe", "sudo apt install ffmpeg");
  row(existsSync(join(ROOT, "node_modules", ".bin", "hyperframes")), "hyperframes CLI", "npm install");
  row(hasBin("google-chrome") || hasBin("chromium") || existsSync(join(process.env.HOME ?? "", ".cache", "puppeteer")), "a Chrome/Chromium for rendering", "install Chrome or let hyperframes download one on first render");
  console.log(`\nproviders: llm=${cfg.providers.llm}  tts=${cfg.providers.tts}  image=${cfg.providers.image}`);
  console.log(`llm resolves to: ${resolveLlm(cfg.providers.llm)}`);
  row(cfg.providers.llm !== "anthropic" || !!process.env.ANTHROPIC_API_KEY, "ANTHROPIC_API_KEY (llm=anthropic)", "add to .env");
  row(cfg.providers.tts !== "elevenlabs" || !!process.env.ELEVENLABS_API_KEY, "ELEVENLABS_API_KEY (tts=elevenlabs)", "add to .env");
  row(cfg.providers.tts !== "piper" || (hasBin("piper") || existsSync(join(process.env.HOME ?? "", ".local/share/piper/venv/bin/piper"))), "piper (tts=piper)", "pipx install piper-tts");
  row(cfg.providers.tts !== "espeak" || hasBin("espeak-ng"), "espeak-ng (tts=espeak)", "sudo apt install espeak-ng");
  row(cfg.providers.image !== "openai" || !!process.env.OPENAI_API_KEY, "OPENAI_API_KEY (image=openai)", "add to .env");
  if (cfg.providers.llm === "mock" || cfg.providers.tts === "silent" || cfg.providers.image === "placeholder")
    console.log("\nnote: mock/silent/placeholder providers are for dry runs. Override in config/studio.local.json.");
}

main().catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
