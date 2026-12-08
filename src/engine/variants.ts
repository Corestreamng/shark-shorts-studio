/** Best-of-N: write several scripts from different opening angles, judge each blind with the rubric, rank them. */
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { log, readJson, writeJson } from "../lib/util.ts";
import { completeJson } from "../providers/llm.ts";
import { mockScript, systemPrompt } from "../pipeline/prompts.ts";
import { validateScript } from "../pipeline/validate.ts";
import { commitScript } from "./history.ts";
import { judgeScript, judgeSetting, type Review } from "./review.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export const ANGLES: Record<string, string[]> = {
  howto: ["Lead with the surprising result you will demonstrate.", "Lead with the common mistake most people make.", "Lead with the payoff, then show the shortest path to it."],
  "animated-story": ["Open on a strange, specific image already in motion.", "Open on a question the viewer cannot answer yet.", "Open mid-conflict with the stakes visible."],
  mythic: ["Open on an eerie, specific line of testimony.", "Open on the impossible image, shown plainly.", "Open on the cost: what the legend took from someone."],
};

export interface VariantFile { id: string; angle: string; provider: string; at: string; script: Script; review: Review }
export type VariantMeta = Pick<VariantFile, "id" | "angle" | "provider" | "at"> & { hook: string; total: number; verdict: string; issues: number; scenes: number };

const dir = (pr: Project) => pr.p("variants");

export function listVariants(pr: Project): VariantMeta[] {
  if (!existsSync(dir(pr))) return [];
  return readdirSync(dir(pr)).filter(f => f.endsWith(".json")).map(f => {
    const v = readJson<VariantFile>(`${dir(pr)}/${f}`);
    return { id: v.id, angle: v.angle, provider: v.provider, at: v.at, hook: v.script.hook, total: v.review.total, verdict: v.review.verdict, issues: v.review.issues.length, scenes: v.script.scenes.length };
  }).sort((a, b) => b.total - a.total);
}

export async function variantsStage(pr: Project, n = 3) {
  log.step(`variants (best of ${n})`);
  n = Math.max(2, Math.min(5, n));
  const brief = readJson<{ topic: string; notes?: string }>(pr.p("brief.json"));
  const setting = pr.config.providers.llm;
  const angles = ANGLES[pr.format.id] ?? ANGLES.howto;
  rmSync(dir(pr), { recursive: true, force: true });
  mkdirSync(dir(pr), { recursive: true });

  const made = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const angle = angles[i % angles.length];
    const user = `Topic: ${brief.topic}\nChannel niche: ${pr.config.channel.niche}\n${brief.notes ? `Notes: ${brief.notes}\n` : ""}Opening angle for THIS version: ${angle}\nReturn ONLY the JSON script.`;
    const r = await completeJson(setting, { system: systemPrompt(pr.format, pr), user, mock: () => ({ ...mockScript(brief.topic, pr.format), title: `[mock] ${brief.topic} v${i + 1}` }) }, validateScript);
    log.info(`v${i + 1} written via ${r.provider}: "${r.value.hook}"`);
    return { i, angle, script: r.value, provider: r.provider };
  }));

  // Judge each independently (fresh sessions, no knowledge of which angle or version it is).
  const judged = await Promise.all(made.map(async m => ({ ...m, review: await judgeScript(pr, m.script, judgeSetting(pr, m.script), { web: false }) })));
  for (const j of judged) {
    const id = `v${j.i + 1}`;
    writeJson(`${dir(pr)}/${id}.json`, { id, angle: j.angle, provider: j.provider, at: new Date().toISOString(), script: j.script, review: j.review } satisfies VariantFile);
    log.info(`${id}: ${j.review.total}/100 ${j.review.verdict} — "${j.script.hook}"`);
  }
  const ranked = listVariants(pr);
  if (!existsSync(pr.p("script.json")) && ranked[0]) {
    const best = readJson<VariantFile>(`${dir(pr)}/${ranked[0].id}.json`);
    commitScript(pr, best.script, `generated with ${best.provider} (best of ${n}: ${best.id})`);
    log.ok(`no script yet: applied the top-scoring version (${ranked[0].id}, ${ranked[0].total}/100)`);
  } else log.ok(`ranked: ${ranked.map(v => `${v.id}=${v.total}`).join("  ")} — pick one to use it`);
  return ranked;
}

export function applyVariant(pr: Project, id: string) {
  if (!/^v\d$/.test(id) || !existsSync(`${dir(pr)}/${id}.json`)) throw new Error(`No variant ${id}`);
  const v = readJson<VariantFile>(`${dir(pr)}/${id}.json`);
  return commitScript(pr, v.script, `variant ${id} (${v.angle})`);
}
