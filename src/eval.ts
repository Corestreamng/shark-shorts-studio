/**
 * Regression check for prompts: write scripts for a fixed topic set, score each with the blind rubric judge,
 * and compare with the previous run. Costs LLM calls, so run it when you change prompts/rubrics, not every day.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, readJson, writeJson } from "./lib/util.ts";
import { loadConfig, loadFormat, type Project } from "./project.ts";
import { completeJson } from "./providers/llm.ts";
import { mockScript, systemPrompt } from "./pipeline/prompts.ts";
import { validateScript } from "./pipeline/validate.ts";
import { judgeScript } from "./engine/review.ts";
import type { FormatId } from "./types.ts";

interface Row { id: string; format: string; hook: string; total: number; verdict: string; overfit: string[]; provider: string }

export async function runEval(o: { format?: string; limit?: number } = {}) {
  log.step("eval");
  const cfg = loadConfig();
  let topics = readJson<{ id: string; format: FormatId; topic: string }[]>(join(ROOT, "evaluations", "topics.json"));
  if (o.format) topics = topics.filter(t => t.format === o.format);
  if (o.limit) topics = topics.slice(0, o.limit);
  const rows: Row[] = [];
  for (const t of topics) {
    const format = loadFormat(t.format);
    const fake = { slug: `_eval-${t.id}`, dir: "", p: (...x: string[]) => join(ROOT, "evaluations", ...x), config: cfg, format } as Project;
    const w = await completeJson(cfg.providers.llm, {
      system: systemPrompt(format), user: `Topic: ${t.topic}\nChannel niche: general\nReturn ONLY the JSON script.`,
      mock: () => mockScript(t.topic, format),
    }, validateScript);
    const r = await judgeScript(fake, w.value, undefined, { web: false });
    rows.push({ id: t.id, format: t.format, hook: w.value.hook, total: r.total, verdict: r.verdict, overfit: r.overfit.map(x => x.tag), provider: w.provider });
    log.info(`${t.id.padEnd(8)} ${String(r.total).padStart(3)}/100 ${r.verdict.padEnd(6)} "${w.value.hook}"`);
  }
  const dir = join(ROOT, "evaluations", "reports");
  mkdirSync(dir, { recursive: true });
  const prev = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".json")).sort().at(-1) : undefined;
  const avg = (xs: Row[]) => (xs.length ? Math.round(xs.reduce((a, r) => a + r.total, 0) / xs.length) : 0);
  const by = (rs: Row[]) => Object.fromEntries([...new Set(rs.map(r => r.format))].map(f => [f, avg(rs.filter(r => r.format === f))]));
  const report = { at: new Date().toISOString(), average: avg(rows), byFormat: by(rows), overfitTags: rows.reduce((a, r) => a + r.overfit.length, 0), rows };
  writeFileSync(join(dir, `${report.at.replace(/[:.]/g, "-")}.json`), JSON.stringify(report, null, 2) + "\n");
  log.ok(`average ${report.average}/100 · ${JSON.stringify(report.byFormat)} · overfit tags ${report.overfitTags}`);
  if (prev) {
    const old = readJson<typeof report>(join(dir, prev));
    const d = report.average - old.average;
    log[d < -3 ? "warn" : "ok"](`vs previous run: ${d >= 0 ? "+" : ""}${d} points${d < -3 ? "  ← possible regression, review your last prompt change" : ""}`);
  }
  return report;
}
