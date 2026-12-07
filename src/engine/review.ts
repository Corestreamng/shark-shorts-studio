/**
 * Independent rubric review. A fresh LLM session (preferably a different provider than the author) scores the
 * script on 8 dimensions and lists issues. It never edits anything; the app/CLI turn issues into reviewed edits.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, readJson, writeJson } from "../lib/util.ts";
import { hashOf } from "./hash.ts";
import { completeJson, resolveChain } from "../providers/llm.ts";
import { listHistory } from "./history.ts";
import { validateScript } from "../pipeline/validate.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export const DIMENSIONS = { hook: 15, causality: 15, specificity: 15, voice: 10, visual: 15, pacing: 10, fidelity: 10, format_fit: 10 } as const;
export type Dim = keyof typeof DIMENSIONS;
export type Severity = "blocker" | "major" | "minor" | "note";
export interface ReviewIssue { severity: Severity; scene: string | null; field: string; evidence: string; impact: string; fix: string; rule: string }
export interface Review {
  at: string; scriptHash: string; provider: string;
  scores: Record<Dim, { score: number; max: number; evidence: string }>;
  total: number; verdict: "PASS" | "REVISE"; issues: ReviewIssue[]; overfit: { tag: string; evidence: string }[];
}

const SEV: Severity[] = ["blocker", "major", "minor", "note"];
const FIELDS = ["hook", "narration", "onScreen", "visual", "locks", "cta", "title", "structure"];

/** Normalise whatever the model returned. Totals and verdict are computed here, never trusted from the model. */
export function parseReview(raw: any, script: Script, provider: string): Review {
  if (!raw || typeof raw !== "object" || !raw.scores) throw new Error("Invalid review JSON: missing scores");
  const ids = new Set(script.scenes.map(s => s.id));
  const scores = {} as Review["scores"];
  let total = 0;
  for (const [d, max] of Object.entries(DIMENSIONS) as [Dim, number][]) {
    const e = raw.scores[d];
    const n = Number(e?.score);
    if (!Number.isFinite(n)) throw new Error(`Invalid review JSON: score for "${d}" is not a number`);
    const score = Math.max(0, Math.min(max, Math.round(n)));
    scores[d] = { score, max, evidence: String(e?.evidence ?? "").slice(0, 400) };
    total += score;
  }
  const issues: ReviewIssue[] = (Array.isArray(raw.issues) ? raw.issues : []).slice(0, 30).map((i: any) => ({
    severity: SEV.includes(i?.severity) ? i.severity : "minor",
    scene: typeof i?.scene === "string" && ids.has(i.scene) ? i.scene : null,
    field: FIELDS.includes(i?.field) ? i.field : "structure",
    evidence: String(i?.evidence ?? "").slice(0, 400), impact: String(i?.impact ?? "").slice(0, 400),
    fix: String(i?.fix ?? "").slice(0, 500), rule: String(i?.rule ?? "").slice(0, 200),
  })).filter((i: ReviewIssue) => i.fix);
  issues.sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity));
  const overfit = (Array.isArray(raw.overfit) ? raw.overfit : []).filter((o: any) => o?.tag && o?.evidence).map((o: any) => ({ tag: String(o.tag), evidence: String(o.evidence).slice(0, 300) }));
  const verdict = total >= 75 && !issues.some(i => i.severity === "blocker") ? "PASS" : "REVISE";
  return { at: new Date().toISOString(), scriptHash: hashOf(script), provider, scores, total, verdict, issues, overfit };
}

/** Prefer a provider other than the one that wrote the script, so the judge is not grading its own homework. */
export function judgeSetting(pr: Project, script: Script): string {
  const setting = pr.config.providers.llm;
  const author = listHistory(pr).at(-1)?.reason.match(/with ([\w-]+)/)?.[1];
  const chain = resolveChain(setting).map(p => p.id);
  if (!author || chain.length < 2 || !chain.includes(author)) return setting;
  return [...chain.filter(id => id !== author), author].join(",");
}

export async function judgeScript(pr: Project, script: Script, setting = judgeSetting(pr, script)): Promise<Review> {
  const rubric = readFileSync(join(ROOT, "formats", "rubric.md"), "utf8");
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ topic: string; notes?: string }>(pr.p("brief.json")) : { topic: "" };
  const user = `FORMAT: ${pr.format.label} (target ${pr.format.targetSeconds[0]}-${pr.format.targetSeconds[1]}s)\nTOPIC: ${brief.topic}\n${brief.notes ? `NOTES: ${brief.notes}\n` : ""}\nSCRIPT:\n${JSON.stringify(script, null, 2)}\n\nReturn ONLY the review JSON.`;
  const r = await completeJson(setting, { system: rubric, user, mock: () => mockReview(script) }, raw => parseReview(raw, script, "?"));
  return { ...r.value, provider: r.provider };
}

function mockReview(script: Script) {
  const scores = Object.fromEntries(Object.entries(DIMENSIONS).map(([d, m]) => [d, { score: Math.round(m * 0.5), evidence: "mock" }]));
  return { scores, issues: [{ severity: "major", scene: script.scenes[0].id, field: "hook", evidence: script.hook, impact: "mock", fix: "Make the hook more specific.", rule: "open strong" }], overfit: [] };
}

export async function reviewStage(pr: Project) {
  log.step("quality review");
  const script = validateScript(readJson(pr.p("script.json")));
  const r = await judgeScript(pr, script);
  writeJson(pr.p("review.json"), r);
  log.ok(`${r.total}/100 · ${r.verdict} · ${r.issues.length} issue(s) · judged by ${r.provider}`);
  for (const i of r.issues.slice(0, 6)) log.info(`${i.severity.toUpperCase().padEnd(7)} ${i.scene ?? "global"} ${i.field}: ${i.fix}`);
  return r;
}

export const loadReview = (pr: Project): (Review & { fresh: boolean }) | null => {
  if (!existsSync(pr.p("review.json"))) return null;
  const r = readJson<Review>(pr.p("review.json"));
  const s = existsSync(pr.p("script.json")) ? readJson<Script>(pr.p("script.json")) : null;
  return { ...r, fresh: !!s && hashOf(s) === r.scriptHash };
};

/** One edit instruction covering the issues worth fixing, plus the scenes they touch. */
export function fixPlan(r: Review, minSeverity: Severity = "major") {
  const keep = r.issues.filter(i => SEV.indexOf(i.severity) <= SEV.indexOf(minSeverity));
  const scenes = [...new Set(keep.map(i => i.scene).filter(Boolean) as string[])];
  const global = keep.some(i => !i.scene);
  return {
    count: keep.length, scenes, allowGlobal: global,
    instruction: keep.length ? "Fix these review issues without changing anything else:\n" + keep.map((i, n) => `${n + 1}. [${i.scene ?? "global"}/${i.field}] ${i.fix}`).join("\n") : "",
  };
}
