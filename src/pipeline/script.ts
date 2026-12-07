import { existsSync, writeFileSync } from "node:fs";
import { readJson, log } from "../lib/util.ts";
import { completeJson, resolveLlm } from "../providers/llm.ts";
import { validateScript } from "./validate.ts";
import { commitScript } from "../engine/history.ts";
import { mockScript, systemPrompt } from "./prompts.ts";
import type { Project } from "../project.ts";

/** Generates script.json if missing (or `force`). An existing script is the user's source of truth and is never overwritten silently. */
export async function scriptStage(pr: Project, force = false) {
  log.step("script");
  if (existsSync(pr.p("script.json")) && !force) {
    validateScript(readJson(pr.p("script.json")));
    return log.ok("script.json exists (regenerate from the app to replace it — the old one stays in history)");
  }
  const brief = readJson<{ topic: string; notes?: string }>(pr.p("brief.json"));
  const setting = pr.config.providers.llm;
  if (setting === "manual") {
    writeFileSync(pr.p("script.TODO.md"), `Write script.json here (see formats/schema.md and formats/${pr.format.id}/prompt.md).\nTopic: ${brief.topic}\n`);
    throw new Error(`llm is "manual": write ${pr.p("script.json")} yourself, or paste one in the app.`);
  }
  log.info(`llm: ${setting === "auto" ? `auto → ${resolveLlm(setting)} first` : setting}`);
  const { value, provider, repaired } = await completeJson(setting, {
    system: systemPrompt(pr.format),
    user: `Topic: ${brief.topic}\nChannel niche: ${pr.config.channel.niche}\n${brief.notes ? `Notes: ${brief.notes}\n` : ""}Return ONLY the JSON script.`,
    mock: () => mockScript(brief.topic, pr.format),
  }, validateScript);
  commitScript(pr, value, existsSync(pr.p("script.json")) ? `regenerated with ${provider}` : `generated with ${provider}`);
  log.ok(`${value.scenes.length} scenes via ${provider}${repaired ? " (self-repaired)" : ""} · hook: "${value.hook}"`);
}
