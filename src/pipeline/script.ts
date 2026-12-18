import { existsSync, writeFileSync } from "node:fs";
import { readJson, log } from "../lib/util.ts";
import { completeJson, resolveLlm } from "../providers/llm.ts";
import { validateScript } from "./validate.ts";
import { commitScript } from "../engine/history.ts";
import { mockScript, systemPrompt } from "./prompts.ts";
import { evidenceBlock, isFactual, research } from "../engine/evidence.ts";
import { scanAssetsFolder } from "../engine/assets.ts";
import type { Brief, Project } from "../project.ts";

/** Generates script.json if missing (or `force`). An existing script is the user's source of truth and is never overwritten silently. */
export async function scriptStage(pr: Project, force = false) {
  log.step("script");
  if (existsSync(pr.p("script.json")) && !force) {
    validateScript(readJson(pr.p("script.json")));
    return log.ok("script.json exists (regenerate from the app to replace it — the old one stays in history)");
  }
  const brief = readJson<Brief>(pr.p("brief.json"));
  const setting = pr.config.providers.llm;
  if (setting === "manual") {
    writeFileSync(pr.p("script.TODO.md"), `Write script.json here (see formats/schema.md and formats/${pr.format.id}/prompt.md).\nTopic: ${brief.topic}\n`);
    throw new Error(`llm is "manual": write ${pr.p("script.json")} yourself, or paste one in the app.`);
  }
  log.info(`llm: ${setting === "auto" ? `auto → ${resolveLlm(setting)} first` : setting}`);
  // Informational formats research first: the writer may only state facts that were read and quoted from a source.
  let evidence = "";
  if (isFactual(pr) && setting !== "mock") {
    try { evidence = evidenceBlock(await research(pr, [], 10)); } catch (e: any) { log.warn(`research skipped (${String(e.message).replace(/\s+/g, " ").slice(0, 200)}); writing without an evidence pack`); }
  }
  let guideContext = "";
  if ((brief.assetsDir || brief.docsDir) && existsSync(brief.assetsDir ?? brief.docsDir!)) {
    try {
      const scan = scanAssetsFolder(brief.assetsDir ?? brief.docsDir!, brief.docsDir);
      if (scan.guides.length || scan.files.length) {
        const lines = [
          ...scan.guides.slice(0, 6).map(g => `- Guide "${g.title}": ${g.excerpt}`),
          ...scan.files.slice(0, 20).map(f => `- Media "${f.name}" (${f.kind})${f.caption ? `: ${f.caption}` : ""}`),
        ];
        guideContext = `\nPROJECT SOURCE GUIDES & MEDIA:\n${lines.join("\n")}\n`;
      }
    } catch { /* ignore unreadable external folder */ }
  }
  const charLines = brief.conversation?.characters?.length
    ? `Characters: ${brief.conversation.characters.map(c => `${c.name}${c.persona ? ` (${c.persona})` : ""}`).join("; ")}\n`
    : "";
  const { value, provider, repaired } = await completeJson(setting, {
    system: systemPrompt(pr.format, pr),
    user: `Format: ${pr.format.id} (${pr.format.label})\nTopic: ${brief.topic}\nChannel niche: ${pr.config.channel.niche}\n${charLines}${brief.notes ? `Notes: ${brief.notes}\n` : ""}${guideContext}${evidence ? `\n${evidence}\n\n` : ""}Return ONLY the JSON script.`,
    mock: () => mockScript(brief.topic, pr.format),
  }, validateScript);
  if (value.format !== pr.format.id) value.format = pr.format.id;
  commitScript(pr, value, existsSync(pr.p("script.json")) ? `regenerated with ${provider}` : `generated with ${provider}`);
  log.ok(`${value.scenes.length} scenes via ${provider}${repaired ? " (self-repaired)" : ""} · hook: "${value.hook}"`);
}
