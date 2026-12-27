/** One place that knows how to run a named stage, used by BOTH the CLI and the API server so they behave identically. */
import { build } from "./build.ts";
import { estimate, type Estimate } from "./estimate.ts";
import { benchmarkStage } from "./benchmark.ts";
import { loadReview, reviewStage, fixPlan, newFigures, type Severity } from "./review.ts";
import { diffScripts } from "./history.ts";
import { readJson } from "../lib/util.ts";
import { existsSync } from "node:fs";
import { polishStage } from "./polish.ts";
import { variantsStage } from "./variants.ts";
import { commitScript } from "./history.ts";
import { reviseScript, type Proposal } from "./revise.ts";
import { readScript } from "./graph.ts";
import { scriptStage } from "../pipeline/script.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { lookStage } from "../pipeline/look.ts";
import { renderStage } from "../pipeline/render.ts";
import { qaStage } from "../pipeline/qa.ts";
import { metaStage } from "../pipeline/meta.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export const STAGES = ["build", "draft", "script", "review", "polish", "compare", "variants", "voice", "visuals", "compose", "look", "render", "qa", "meta", "benchmark"] as const;
export type Stage = (typeof STAGES)[number];
const PAID_STAGES = new Set(["build", "draft", "voice", "visuals", "redraw"]);

export class PaidConfirmRequired extends Error {
  estimate: Estimate;
  constructor(e: Estimate) { super("This will use paid services. Confirm to continue."); this.estimate = e; }
}

/** Throws PaidConfirmRequired when the run would spend money and the user has not confirmed. */
export function guardPaid(pr: Project, stage: string, o: { force?: boolean; confirm?: boolean }) {
  if (!PAID_STAGES.has(stage) || o.confirm) return;
  const e = estimate(pr, stage, o.force);
  if (e.paid) throw new PaidConfirmRequired(e);
}

export async function runStage(pr: Project, stage: string, o: { force?: boolean; n?: number; a?: number; b?: number; quality?: "draft" | "looks" | "delivery" } = {}): Promise<{ ok?: boolean }> {
  const force = !!o.force;
  switch (stage as Stage) {
    case "build": return { ok: (await build(pr, { force, quality: o.quality })).ok };
    case "draft": return { ok: (await build(pr, { force, noRender: true })).ok };
    case "script": await scriptStage(pr, true); return {};
    case "review": await reviewStage(pr); return {};
    case "polish": await polishStage(pr, o.n ?? 3); return {};
    case "compare": await compareStage(pr, o.a ?? 1, o.b); return {};
    case "variants": await variantsStage(pr, o.n ?? 3); return {};
    case "voice": await voiceStage(pr, force); return {};
    case "visuals": await visualsStage(pr, force); return {};
    case "compose": composeStage(pr, force); return {};
    case "look": await lookStage(pr, o.n ?? 2); return {};
    case "render": composeStage(pr); await renderStage(pr, force); return {};
    case "qa": return { ok: qaStage(pr, force) };
    case "meta": metaStage(pr, force); return {};
    case "benchmark": benchmarkStage(pr); return {};
    default: throw new Error(`Unknown stage "${stage}". Known: ${STAGES.join(", ")}`);
  }
}

/** Turn the (fresh) review's issues into one reviewed edit proposal. Runs the review first if needed. */
export async function proposeFixes(pr: Project, minSeverity: Severity = "major"): Promise<(Proposal & { instruction: string }) | null> {
  let rv = loadReview(pr);
  if (!rv || !rv.fresh) { await reviewStage(pr); rv = loadReview(pr)!; }
  const fp = fixPlan(rv, minSeverity);
  if (!fp.count) return null;
  const script = readScript(pr)!;
  const p = await reviseScript(pr, script, { instruction: fp.instruction, scenes: fp.scenes, allowGlobal: fp.allowGlobal });
  return { ...guardInventedFigures(pr, script, p), instruction: fp.instruction };
}

export function applyProposal(pr: Project, proposal: Proposal, reason: string) {
  return commitScript(pr, proposal.proposal, reason);
}

/** A fix may delete or soften a claim but must never introduce a new number or comparison. Offending fields are put back. */
export function guardInventedFigures(pr: Project, before: Script, p: Proposal): Proposal {
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ topic: string; notes?: string }>(pr.p("brief.json")) : { topic: "" };
  const b = `${brief.topic} ${brief.notes ?? ""}`;
  const next: Script = JSON.parse(JSON.stringify(p.proposal));
  const warnings = [...p.warnings];
  const check = (label: string, prev: string | undefined, cur: string | undefined, put: (v: string | undefined) => void) => {
    if (cur === undefined || cur === prev) return;
    const bad = newFigures(prev ?? "", cur, b);
    if (bad.length) { put(prev); warnings.push(`${label}: the AI added ${bad.map(x => `"${x}"`).join(", ")} (not in your topic or notes), so that field was left as it was.`); }
  };
  for (const f of ["hook", "title", "cta"] as const) check(f, before[f], next[f], v => { (next as any)[f] = v; });
  for (const sc of next.scenes) {
    const old = before.scenes.find(x => x.id === sc.id);
    if (!old) continue;
    check(`${sc.id} narration`, old.narration, sc.narration, v => { sc.narration = v!; });
    check(`${sc.id} on-screen text`, old.onScreen, sc.onScreen, v => { sc.onScreen = v; });
  }
  return { ...p, proposal: next, changes: diffScripts(before, next), warnings };
}

/** Blind duel between two saved revisions (b defaults to the current script). Answers "did my edits help?". */
export async function compareStage(pr: Project, a: number, b?: number) {
  const { getRevision, listHistory } = await import("./history.ts");
  const { duel } = await import("./duel.ts");
  const { log, writeJson } = await import("../lib/util.ts");
  const revB = b ?? listHistory(pr).at(-1)!.rev;
  log.step(`compare revision ${a} vs ${revB} (blind, both orders)`);
  const d = await duel(pr, getRevision(pr, a).script, getRevision(pr, revB).script);
  const verdict = d.decision === "challenger" ? `revision ${revB} is better` : d.decision === "champion" ? `revision ${a} is better` : "no clear difference";
  log[d.decision === "tie" ? "info" : "ok"](`${verdict} (${d.margin >= 0 ? "+" : ""}${d.margin} for ${revB})`);
  for (const r of d.runs) log.info(`${r.order}: ${r.champion} vs ${r.challenger} — ${r.reason}`);
  const out = { at: new Date().toISOString(), a, b: revB, verdict, ...d };
  writeJson(pr.p("compare.json"), out);
  return out;
}
