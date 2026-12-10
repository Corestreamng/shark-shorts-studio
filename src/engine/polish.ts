/**
 * The ratchet. The current script is the champion; each round makes ONE challenger and keeps it only if it is
 * measurably better. Nothing gets worse by iterating:
 *
 *   1. Facts first. Fact debt (false/unverified sentences in the ledger) may never rise, and new sentences must check
 *      clean. Debt is paid down by deleting the offending sentences mechanically — no AI rewording, so nothing new
 *      sneaks in.
 *   2. Quality second. Once debt is zero, the review's invariant/craft issues (never taste) become one scoped fix, and
 *      the challenger must win a blind, position-swapped duel in BOTH orders.
 *   3. Rejected challengers are kept on disk with the reason, and the reason is fed into the next attempt.
 *   4. At the end a fresh before-vs-after duel says whether the whole run improved the script.
 *
 * Ideas taken from drama-skills: blind A/B with swapped positions, ties are not wins, non-inferiority bounds,
 * no re-rolling until it passes, reviewers never edit, taste never blocks, every fix names what to keep.
 */
import { mkdirSync } from "node:fs";
import { log, writeJson } from "../lib/util.ts";
import { readScript } from "./graph.ts";
import { commitScript } from "./history.ts";
import { reviewStage, loadReview, fixPlan } from "./review.ts";
import { ensureLedger, factDebt, removeDebt, type Ledger } from "./ledger.ts";
import { accept, duel, type DuelResult } from "./duel.ts";
import { reviseScript } from "./revise.ts";
import { guardInventedFigures } from "./stages.ts";
import { validateScript } from "../pipeline/validate.ts";
import { evidenceBlock, research } from "./evidence.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export interface Round { round: number; strategy: "ground-in-sources" | "remove-unverified" | "fix-review-issues"; accepted: boolean; why: string; debtBefore: number; debtAfter: number; duel?: Pick<DuelResult, "decision" | "margin">; changes: number; rev?: number | null }
export interface PolishResult {
  rounds: Round[];
  outcome: "passed" | "no-improving-edit" | "round-limit" | "unchecked" | "nothing-to-fix";
  start: { debt: number }; end: { debt: number; total?: number; verdict?: string };
  proof?: { decision: DuelResult["decision"]; margin: number; reasons: string[] };
}

const newFalse = (before: Script, after: Script, l: Ledger) => {
  const had = new Set(factDebt(before, l).items.map(i => i.key));
  return factDebt(after, l).items.filter(i => i.status === "false" && !had.has(i.key)).length;
};

export async function polishStage(pr: Project, maxRounds = 4): Promise<PolishResult> {
  log.step(`polish (ratchet, up to ${maxRounds} rounds)`);
  maxRounds = Math.max(1, Math.min(8, maxRounds));
  const original = readScript(pr)!;
  let champ = original;
  let ledger: Ledger = {};
  let web = false;
  try {
    ({ ledger, web } = await ensureLedger(pr, champ));
  } catch (e: any) {
    log.warn(`web fact check unavailable (${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 160)})`);
  }
  const res: PolishResult = { rounds: [], outcome: "round-limit", start: { debt: factDebt(champ, ledger).total }, end: { debt: 0 } };
  if (!web && factDebt(champ, ledger).unchecked) {
    res.outcome = "unchecked";
    log.warn("facts can't be checked on the web right now, so nothing was changed.");
    return finish(pr, res, champ, ledger);
  }
  let rejections = 0;
  let feedback = "";
  let tried = new Set<string>(); // strategies already tried on the current champion
  const dir = pr.p("polish");
  mkdirSync(dir, { recursive: true });

  for (let round = 1; round <= maxRounds; round++) {
    const debt = factDebt(champ, ledger).total;
    let strategy: Round["strategy"] = "fix-review-issues";
    let cand: Script | null = null;

    const debtItems0 = factDebt(champ, ledger).items.filter(i => i.status === "false" || i.status === "unverified");
    // Facts first: replace failing sentences with researched, quoted facts; only if that loses, fall back to deleting them.
    if (debt > 0 && !tried.has("ground-in-sources")) {
      tried.add("ground-in-sources");
      strategy = "ground-in-sources";
      let ev: Awaited<ReturnType<typeof research>> = [];
      try {
        ev = await research(pr, debtItems0.map(i => `${i.text} (${i.basis})`), 8);
      } catch (e: any) {
        log.warn(`research unavailable (${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 160)})`);
      }
      const instruction = `Rewrite each sentence below in this script's own spoken voice (short, punchy, same rhythm as the lines around it) so it says ONLY what an evidence-pack item supports. Keep the point the sentence was making; drop the unsupported detail. Use a number only if the evidence states that exact number. If no evidence covers the point, replace the sentence with a plain instruction or a filmable beat that asserts nothing. Change nothing else.\n${debtItems0.map(i => `- [${i.scene}] "${i.text}"`).join("\n")}\n\n${evidenceBlock(ev)}`;
      const scenes = [...new Set(debtItems0.map(i => i.scene).filter(Boolean) as string[])];
      const p = guardInventedFigures(pr, champ, await reviseScript(pr, champ, { instruction, scenes, allowGlobal: debtItems0.some(i => i.field === "hook") }));
      if (p.changes.length) { cand = p.proposal; log.info(`round ${round}: grounded ${debtItems0.length} sentence(s) in sources (${p.changes.length} change(s))`); }
    }
    if (!cand && debt > 0 && !tried.has("remove-unverified")) {
      tried.add("remove-unverified");
      const r = removeDebt(champ, ledger);
      if (r.removed.length) { strategy = "remove-unverified"; cand = r.script; log.info(`round ${round}: removing ${r.removed.length} unverified/false sentence(s)`); }
    }
    if (!cand) {
      strategy = "fix-review-issues";
      tried.add("fix-review-issues");
      let rv = loadReview(pr);
      if (!rv || !rv.fresh) { await reviewStage(pr); rv = loadReview(pr)!; }
      if (rv.verdict === "PASS") { res.outcome = "passed"; break; }
      const fp = fixPlan(rv, "major");
      const debtItems = factDebt(champ, ledger).items.filter(i => i.status === "false" || i.status === "unverified");
      const factLines = debtItems.length ? `\nThese sentences failed the fact check; rewrite each so it asserts nothing unverifiable (prefer a filmable action or a plain instruction):\n${debtItems.map(i => `- [${i.scene}] "${i.text}" (${i.basis})`).join("\n")}` : "";
      if (!fp.count && !factLines) { res.outcome = "nothing-to-fix"; break; }
      const instruction = `${fp.instruction || "Fix the following without changing anything else."}${factLines}${feedback ? `\n\nA previous attempt was REJECTED: ${feedback}. Take a different, more conservative approach.` : ""}`;
      const scenes = [...new Set([...fp.scenes, ...debtItems.map(i => i.scene).filter(Boolean) as string[]])];
      const p = guardInventedFigures(pr, champ, await reviseScript(pr, champ, { instruction, scenes, allowGlobal: fp.allowGlobal || debtItems.some(i => i.field === "hook") }));
      if (p.changes.length) cand = p.proposal;
      log.info(`round ${round}: AI fix proposed ${p.changes.length} change(s)`);
    }
    if (!cand) { res.outcome = "nothing-to-fix"; break; }

    cand = validateScript(cand);
    ({ ledger } = await ensureLedger(pr, cand));
    const after = factDebt(cand, ledger).total;
    const nf = newFalse(champ, cand, ledger);
    let d: DuelResult | undefined;
    let verdict = accept(debt, after, nf, { decision: "tie", margin: 0, dims: {} as any, runs: [] });
    if (!(nf > 0 || after > debt)) { d = await duel(pr, champ, cand); verdict = accept(debt, after, nf, d); }

    const row: Round = { round, strategy, accepted: verdict.ok, why: verdict.why, debtBefore: debt, debtAfter: after, duel: d && { decision: d.decision, margin: d.margin }, changes: 0 };
    if (verdict.ok) {
      const c = commitScript(pr, cand, `polish round ${round}: ${verdict.why}`);
      row.changes = c.changes.length; row.rev = c.rev;
      champ = c.script; rejections = 0; feedback = ""; tried = new Set();
      log.ok(`round ${round}: ACCEPTED — ${verdict.why} (revision ${c.rev})`);
    } else {
      writeJson(`${dir}/rejected-round-${round}.json`, { why: verdict.why, duel: d, script: cand });
      rejections++; feedback = verdict.why;
      log.warn(`round ${round}: rejected — ${verdict.why}. Keeping the current script.`);
    }
    res.rounds.push(row);
    if (rejections >= 3 || (rejections >= 2 && tried.has("fix-review-issues"))) { res.outcome = "no-improving-edit"; break; }
  }
  return finish(pr, res, champ, ledger, original);
}

async function finish(pr: Project, res: PolishResult, champ: Script, ledger: Ledger, original?: Script) {
  res.end.debt = factDebt(champ, ledger).total;
  if (original && res.rounds.some(r => r.accepted)) {
    log.info("final check: blind before-vs-after comparison…");
    const d = await duel(pr, original, champ);
    res.proof = { decision: d.decision, margin: d.margin, reasons: d.runs.map(r => r.reason) };
    log[d.decision === "challenger" ? "ok" : "warn"](d.decision === "challenger" ? `the polished script beat the original in both blind orders (+${d.margin})`
      : d.decision === "tie" ? `before vs after is a split decision (${d.margin >= 0 ? "+" : ""}${d.margin}); facts improved ${res.start.debt} → ${res.end.debt}` : `the judge preferred the original (${d.margin}); check History`);
  }
  if (res.outcome !== "unchecked") {
    const rv = loadReview(pr);
    const r = rv && rv.fresh ? rv : await reviewStage(pr);
    res.end.total = r.total; res.end.verdict = r.verdict;
    if (r.verdict === "PASS") res.outcome = "passed";
  }
  log[res.outcome === "passed" ? "ok" : "info"](`polish: ${res.outcome} · fact debt ${res.start.debt} → ${res.end.debt} · ${res.rounds.filter(r => r.accepted).length}/${res.rounds.length} change(s) kept`);
  writeJson(pr.p("polish.json"), { at: new Date().toISOString(), ...res });
  return res;
}
