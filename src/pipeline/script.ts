import { existsSync, writeFileSync } from "node:fs";
import { readJson, log } from "../lib/util.ts";
import { completeJson, resolveLlm } from "../providers/llm.ts";
import { validateScript } from "./validate.ts";
import { commitScript } from "../engine/history.ts";
import { mockScript, reviseSystemPrompt, systemPrompt } from "./prompts.ts";
import { evidenceBlock, isFactual, research } from "../engine/evidence.ts";
import { scanAssetsFolder } from "../engine/assets.ts";
import { detectNarrativeMode, planBlueprint, targetRangeOf } from "./blueprint.ts";
import { extractStyleGrammar } from "../styles/grammar.ts";
import { gateRepairInstruction, runSceneGates } from "../engine/scene-gates.ts";
import { cleanPace, paceOf } from "./pace.ts";
import type { Brief, Project } from "../project.ts";

/** Generates script.json if missing (or `force`). Runs blueprint planning + deterministic gate auto-repair. */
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
  const mode = detectNarrativeMode(pr.format.id, brief.topic, brief.notes, brief.narrativeMode ?? pr.narrativeMode);
  const topicText = `${brief.topic} ${brief.notes ?? ""}`;
  const grammar = extractStyleGrammar(pr.style, topicText);
  const range = targetRangeOf(pr, brief);
  const wps = paceOf(pr.config, pr.style?.delivery ?? undefined).wordsPerSecond || cleanPace(pr.style?.delivery ?? undefined).wordsPerSecond;

  // Stage 1A: Universal Beat Blueprint (teaching | documentary | story) so even weak LLMs stay grounded.
  let blueprint = null;
  if (setting !== "mock") {
    try {
      blueprint = await planBlueprint(pr, brief, evidence, guideContext, { force, mode });
    } catch (e: any) {
      log.warn(`blueprint skipped (${String(e.message).replace(/\s+/g, " ").slice(0, 200)}); writing script directly`);
    }
  } else {
    blueprint = await planBlueprint(pr, brief, evidence, guideContext, { force, mode });
  }

  const charLines = brief.conversation?.characters?.length
    ? `Characters: ${brief.conversation.characters.map(c => `${c.name}${c.persona ? ` (${c.persona})` : ""}`).join("; ")}\n`
    : "";
  const styleCtx = {
    style: pr.style,
    dramaStyle: pr.dramaStyle,
    config: pr.config,
    conversation: pr.conversation ?? brief.conversation,
    topicText,
    durationSeconds: brief.durationSeconds ?? pr.durationSeconds,
    narrativeMode: mode,
    blueprint,
  };
  let { value, provider, repaired } = await completeJson(setting, {
    system: systemPrompt(pr.format, styleCtx),
    user: `Format: ${pr.format.id} (${pr.format.label}) · Mode: ${mode.toUpperCase()}\nTopic: ${brief.topic}\nChannel niche: ${pr.config.channel.niche}\n${charLines}${brief.notes ? `Notes: ${brief.notes}\n` : ""}${guideContext}${evidence ? `\n${evidence}\n\n` : ""}Return ONLY the JSON script.`,
    mock: () => mockScript(brief.topic, pr.format),
  }, validateScript);
  if (value.format !== pr.format.id) value.format = pr.format.id;

  // Stage 1C: Deterministic zero-LLM scene gates + up to 2 targeted auto-repair passes.
  if (setting !== "mock") {
    for (let attempt = 0; attempt < 2; attempt++) {
      const gates = runSceneGates(value, { mode, grammar, range, topic: brief.topic, notes: brief.notes, wps, blueprint });
      const repair = gateRepairInstruction(gates, attempt === 0 && gates.some(g => g.level === "fail"));
      if (!repair) {
        const warns = gates.filter(g => g.level === "warn");
        if (warns.length) log.warn(`script gates warning: ${warns.map(w => w.name).join(", ")}`);
        break;
      }
      log.info(`script gate repair pass ${attempt + 1}: ${gates.filter(g => g.level === "fail").map(g => g.name).join(", ")}`);
      try {
        const fixed = await completeJson(setting, {
          system: reviseSystemPrompt(pr.format, styleCtx),
          user: `TOPIC: ${brief.topic}\n${brief.notes ? `NOTES: ${brief.notes}\n` : ""}\n${repair}\n\nCURRENT SCRIPT:\n${JSON.stringify(value, null, 2)}\n\nReturn ONLY the complete repaired JSON script.`,
        }, validateScript);
        if (fixed.value.format !== pr.format.id) fixed.value.format = pr.format.id;
        value = fixed.value;
        provider = fixed.provider;
        repaired = true;
      } catch (e: any) {
        log.warn(`gate repair pass ${attempt + 1} skipped (${String(e.message).slice(0, 140)})`);
        break;
      }
    }
  }
  commitScript(pr, value, existsSync(pr.p("script.json")) ? `regenerated with ${provider}` : `generated with ${provider}`);
  log.ok(`${value.scenes.length} scenes (${mode}) via ${provider}${repaired ? " (repaired)" : ""} · hook: "${value.hook}"`);
}
