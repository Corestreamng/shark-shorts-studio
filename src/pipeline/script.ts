import { existsSync, writeFileSync } from "node:fs";
import { readJson, writeJson, log, ROOT } from "../lib/util.ts";
import { join } from "node:path";
import { generateScript, resolveLlm } from "../providers/llm.ts";
import { validateScript } from "./validate.ts";
import type { Project } from "../project.ts";

export async function scriptStage(pr: Project, force = false) {
  log.step("script");
  const out = pr.p("script.json");
  if (existsSync(out) && !force) {
    validateScript(readJson(out));
    return log.ok("script.json exists (use --force to regenerate)");
  }
  const brief = readJson<{ topic: string; notes?: string }>(pr.p("brief.json"));
  const provider = pr.config.providers.llm;
  log.info(`llm: ${provider === "auto" ? `auto → ${resolveLlm(provider)}` : provider}`);
  if (provider === "manual") {
    writeFileSync(pr.p("script.TODO.md"),
      `Write script.json here (see formats/schema.md and formats/${pr.format.id}/prompt.md).\nTopic: ${brief.topic}\n`);
    throw new Error(`llm provider is "manual": write ${out} yourself (or ask Claude Code to using formats/${pr.format.id}/prompt.md).`);
  }
  const raw = await generateScript(provider, {
    topic: brief.topic, notes: brief.notes, format: pr.format, channelNiche: pr.config.channel.niche,
  });
  const s = validateScript(raw);
  writeJson(out, s);
  log.ok(`${s.scenes.length} scenes · hook: "${s.hook}"`);
}
