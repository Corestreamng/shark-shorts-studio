/**
 * Review → fix → re-review loop. Every round is a saved script revision (History keeps the original), so nothing is lost.
 * Stops when the script passes, when the AI has nothing left it can fix, or when two rounds in a row don't improve it.
 */
import { log, writeJson } from "../lib/util.ts";
import { reviewStage, loadReview } from "./review.ts";
import { applyProposal, proposeFixes } from "./stages.ts";
import type { Project } from "../project.ts";

export interface PolishResult { rounds: { round: number; total: number; verdict: string; blockers: number; applied: number }[]; outcome: "passed" | "nothing-to-fix" | "no-progress" | "round-limit" | "unchecked" }

export async function polishStage(pr: Project, maxRounds = 3): Promise<PolishResult> {
  log.step(`polish (up to ${maxRounds} fix rounds)`);
  maxRounds = Math.max(1, Math.min(5, maxRounds));
  const rounds: PolishResult["rounds"] = [];
  let outcome: PolishResult["outcome"] = "round-limit";
  for (let round = 1; round <= maxRounds + 1; round++) {
    await reviewStage(pr);
    const rv = loadReview(pr)!;
    const row = { round, total: rv.total, verdict: rv.verdict, blockers: rv.issues.filter(i => i.severity === "blocker").length, applied: 0 };
    rounds.push(row);
    if (rv.verdict === "PASS") { outcome = "passed"; break; }
    if (rv.needsWebCheck && !rv.issues.some(i => i.severity === "blocker")) { outcome = "unchecked"; break; }
    const best = Math.max(...rounds.slice(0, -1).map(r => r.total), -1);
    if (rounds.length >= 3 && rv.total <= best && rounds[rounds.length - 2].total <= Math.max(...rounds.slice(0, -2).map(r => r.total))) { outcome = "no-progress"; break; }
    if (round > maxRounds) break;
    const p = await proposeFixes(pr, "major");
    if (!p || !p.changes.length) { outcome = "nothing-to-fix"; break; }
    const r = applyProposal(pr, p, `AI fixes from review (polish round ${round})`);
    row.applied = r.changes.length;
    log.ok(`round ${round}: ${rv.total}/100, ${row.blockers} blocker(s) → applied ${r.changes.length} change(s) as revision ${r.rev}`);
  }
  const last = rounds.at(-1)!;
  log[outcome === "passed" ? "ok" : "warn"](
    outcome === "passed" ? `passed at ${last.total}/100 after ${rounds.length - 1} fix round(s)`
    : outcome === "unchecked" ? `stopped at ${last.total}/100: the facts could not be checked against sources (web check failed or no web-capable AI). Try again when Claude Code is available.`
    : outcome === "nothing-to-fix" ? `stopped at ${last.total}/100: the AI has no safe automatic fix left. Read the remaining issues and edit by hand or with “Edit with AI”.`
    : outcome === "no-progress" ? `stopped at ${last.total}/100: two rounds in a row did not improve it.`
    : `stopped at ${last.total}/100 after ${maxRounds} rounds.`);
  const res = { rounds, outcome };
  writeJson(pr.p("polish.json"), { at: new Date().toISOString(), ...res });
  return res;
}
