/**
 * Blind pairwise duel (idea from drama-skills' content-quality gate): one fresh judge session sees two scripts as
 * A and B, scores both on the same rubric, and we run it twice with the positions swapped. Relative judgments are far
 * less noisy than absolute scores, and the swap cancels position bias. A split decision is a TIE, never a win.
 */
import { existsSync } from "node:fs";
import { readJson } from "../lib/util.ts";
import { completeJson } from "../providers/llm.ts";
import { DIMENSIONS, type Dim } from "./review.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

const SYSTEM = `You are a blind judge comparing two versions (A and B) of the same short-video script. You do not know which is older or newer, who wrote them, or why they differ. Score A and B independently first, then compare.
Dimensions (max): hook 15, causality 15, specificity 15, voice 10, visual 15, pacing 10, fidelity 10, format_fit 10.
Anchors (percent of max): 0-20 missing; 25-40 weak; 45-60 works with common flaws; 65-80 strong; 85-100 exceptional.
Do NOT reward length, extra numbers, extra claims or more steps. A shorter version that says less but says it cleanly can win. Fidelity rewards staying within the topic and notes and penalizes invented specifics.
Integer scores only. Give one short evidence quote per dimension for each version.
Return ONLY JSON: {"A":{"hook":{"score":0,"evidence":""},...},"B":{...},"reason":"one sentence on the decisive difference"}`;

export interface DuelRun { order: "champion-first" | "challenger-first"; champion: number; challenger: number; dims: Record<Dim, number>; reason: string; provider: string }
export interface DuelResult { decision: "challenger" | "champion" | "tie"; margin: number; dims: Record<Dim, number>; runs: DuelRun[] }

function side(raw: any, k: "A" | "B") {
  const s = raw?.[k];
  if (!s || typeof s !== "object") throw new Error(`Invalid duel JSON: missing ${k}`);
  const out = {} as Record<Dim, number>;
  for (const [d, max] of Object.entries(DIMENSIONS) as [Dim, number][]) {
    const n = Number(s[d]?.score ?? s[d]);
    if (!Number.isFinite(n)) throw new Error(`Invalid duel JSON: ${k}.${d} is not a number`);
    out[d] = Math.max(0, Math.min(max, Math.round(n)));
  }
  return out;
}
export const parseDuel = (raw: any) => ({ A: side(raw, "A"), B: side(raw, "B"), reason: String(raw?.reason ?? "").slice(0, 300) });
const total = (x: Record<Dim, number>) => Object.values(x).reduce((a, b) => a + b, 0);

/** Combine the two position-swapped runs. Both must agree for a win; otherwise it is a tie. */
export function decide(runs: DuelRun[]): DuelResult {
  const margins = runs.map(r => r.challenger - r.champion);
  const margin = Math.round((margins.reduce((a, b) => a + b, 0) / margins.length) * 10) / 10;
  const dims = {} as Record<Dim, number>;
  for (const d of Object.keys(DIMENSIONS) as Dim[]) dims[d] = Math.round((runs.reduce((a, r) => a + r.dims[d], 0) / runs.length) * 10) / 10;
  const decision = margins.every(m => m > 0) ? "challenger" : margins.every(m => m < 0) ? "champion" : "tie";
  return { decision, margin, dims, runs };
}

export async function duel(pr: Project, champion: Script, challenger: Script, setting = pr.config.providers.llm): Promise<DuelResult> {
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ topic: string; notes?: string }>(pr.p("brief.json")) : { topic: "" };
  const head = `FORMAT: ${pr.format.label} (target ${pr.format.targetSeconds[0]}-${pr.format.targetSeconds[1]}s)\nTOPIC: ${brief.topic}${brief.notes ? `\nNOTES: ${brief.notes}` : ""}`;
  const show = (s: Script) => JSON.stringify({ title: s.title, hook: s.hook, scenes: s.scenes.map(x => ({ narration: x.narration, onScreen: x.onScreen, picture: x.visual.prompt })), cta: s.cta }, null, 1);
  const runs: DuelRun[] = [];
  for (const order of ["champion-first", "challenger-first"] as const) {
    const [a, b] = order === "champion-first" ? [champion, challenger] : [challenger, champion];
    const r = await completeJson(setting, { system: SYSTEM, user: `${head}\n\nVERSION A:\n${show(a)}\n\nVERSION B:\n${show(b)}\n\nReturn ONLY the JSON.`, mock: () => mockDuel() }, parseDuel);
    const [ch, cl] = order === "champion-first" ? [r.value.A, r.value.B] : [r.value.B, r.value.A];
    const dims = {} as Record<Dim, number>;
    for (const d of Object.keys(DIMENSIONS) as Dim[]) dims[d] = cl[d] - ch[d];
    runs.push({ order, champion: total(ch), challenger: total(cl), dims, reason: r.value.reason, provider: r.provider });
  }
  return decide(runs);
}

function mockDuel() {
  const s = Object.fromEntries(Object.entries(DIMENSIONS).map(([d, m]) => [d, { score: Math.round(m / 2), evidence: "mock" }]));
  return { A: s, B: s, reason: "mock" };
}

/**
 * Acceptance rule (lexicographic, facts first):
 * - more fact debt, or any new false sentence → reject;
 * - less fact debt → accept unless the duel clearly lost (both orders) by more than 2 points (non-inferiority);
 * - same fact debt → accept only on a clear win in both orders.
 */
export function accept(champDebt: number, challDebt: number, newFalse: number, d: DuelResult): { ok: boolean; why: string } {
  if (newFalse > 0) return { ok: false, why: `introduced ${newFalse} false sentence(s)` };
  if (challDebt > champDebt) return { ok: false, why: `fact debt rose ${champDebt} → ${challDebt}` };
  if (challDebt < champDebt) {
    if (d.decision === "champion" && d.margin < -2) return { ok: false, why: `fixed facts (${champDebt} → ${challDebt}) but the script got clearly worse (${d.margin} points)` };
    return { ok: true, why: `fact debt ${champDebt} → ${challDebt}; quality ${d.decision === "tie" ? "held" : d.decision === "challenger" ? "improved" : "within 2 points"} (${d.margin >= 0 ? "+" : ""}${d.margin})` };
  }
  if (d.decision === "challenger") return { ok: true, why: `won both blind comparisons (+${d.margin})` };
  return { ok: false, why: d.decision === "tie" ? `no clear improvement (split decision, ${d.margin >= 0 ? "+" : ""}${d.margin})` : `judged worse in both orders (${d.margin})` };
}
