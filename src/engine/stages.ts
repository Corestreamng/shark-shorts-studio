/** One place that knows how to run a named stage, used by BOTH the CLI and the API server so they behave identically. */
import { build } from "./build.ts";
import { estimate, type Estimate } from "./estimate.ts";
import { benchmarkStage } from "./benchmark.ts";
import { loadReview, reviewStage, fixPlan, type Severity } from "./review.ts";
import { polishStage } from "./polish.ts";
import { variantsStage } from "./variants.ts";
import { commitScript } from "./history.ts";
import { reviseScript, type Proposal } from "./revise.ts";
import { readScript } from "./graph.ts";
import { scriptStage } from "../pipeline/script.ts";
import { voiceStage } from "../pipeline/voice.ts";
import { visualsStage } from "../pipeline/visuals.ts";
import { composeStage } from "../pipeline/compose.ts";
import { renderStage } from "../pipeline/render.ts";
import { qaStage } from "../pipeline/qa.ts";
import { metaStage } from "../pipeline/meta.ts";
import type { Project } from "../project.ts";

export const STAGES = ["build", "draft", "script", "review", "polish", "variants", "voice", "visuals", "compose", "render", "qa", "meta", "benchmark"] as const;
export type Stage = (typeof STAGES)[number];
const PAID_STAGES = new Set(["build", "draft", "voice", "visuals"]);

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

export async function runStage(pr: Project, stage: string, o: { force?: boolean; n?: number } = {}): Promise<{ ok?: boolean }> {
  const force = !!o.force;
  switch (stage as Stage) {
    case "build": return { ok: (await build(pr, { force })).ok };
    case "draft": return { ok: (await build(pr, { force, noRender: true })).ok };
    case "script": await scriptStage(pr, true); return {};
    case "review": await reviewStage(pr); return {};
    case "polish": await polishStage(pr, o.n ?? 3); return {};
    case "variants": await variantsStage(pr, o.n ?? 3); return {};
    case "voice": await voiceStage(pr, force); return {};
    case "visuals": await visualsStage(pr, force); return {};
    case "compose": composeStage(pr, force); return {};
    case "render": composeStage(pr); renderStage(pr, force); return {};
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
  return { ...p, instruction: fp.instruction };
}

export function applyProposal(pr: Project, proposal: Proposal, reason: string) {
  return commitScript(pr, proposal.proposal, reason);
}
