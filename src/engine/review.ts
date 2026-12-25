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
import { ensureLedger, factDebt } from "./ledger.ts";
import { validateScript } from "../pipeline/validate.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export const DIMENSIONS = {
  hook: 12,
  causality: 12,
  grounding_depth: 15,
  specificity: 12,
  visual_storytelling: 15,
  voice: 10,
  pacing: 10,
  fidelity: 7,
  format_fit: 7,
} as const;
export type Dim = keyof typeof DIMENSIONS;
export type Severity = "blocker" | "major" | "minor" | "note";
/** invariant = breaks the brief, facts, logic or format promise; craft = clear craft-default violation; taste = preference (never auto-fixed, never blocks). */
export type IssueKind = "invariant" | "craft" | "taste";
export interface ReviewIssue { severity: Severity; scene: string | null; field: string; evidence: string; impact: string; fix: string; rule: string; kind: IssueKind; keep: string }
export interface Claim { scene: string | null; text: string; status: "verified" | "false" | "unverified" | "internal" | "fiction"; basis: string; sources?: string[]; quote?: string; audited?: boolean }
export interface Review {
  claims: Claim[];
  /** how facts were checked: live web sources, or the model's own knowledge only */
  factCheck: "web" | "knowledge";
  /** real-world claims exist but were not checked against sources, so the script cannot pass yet */
  needsWebCheck: boolean;
  at: string; scriptHash: string; provider: string;
  scores: Record<Dim, { score: number; max: number; evidence: string }>;
  total: number; verdict: "PASS" | "REVISE"; issues: ReviewIssue[]; overfit: { tag: string; evidence: string }[];
}

const SEV: Severity[] = ["blocker", "major", "minor", "note"];
const FIELDS = ["hook", "narration", "onScreen", "visual", "locks", "cta", "title", "structure"];

export const CLAIM = /\d|\b(percent|double[sd]?|triple[sd]?|(?:two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million)(?:\s+times)?)\b/i;

const figures = (t: string) => new Set([...t.matchAll(new RegExp(CLAIM.source, "gi"))].map(m => m[0].toLowerCase()));
/** Numbers/comparisons in `next` that neither `prev` nor the brief contained. */
export const newFigures = (prev: string, next: string, brief = "") => { const had = figures(`${prev} ${brief}`); return [...figures(next)].filter(f => !had.has(f)); };

/** Mechanical guard: numeric/comparative claims in the hook that the brief did not supply are blockers. */
export function unsupportedHookClaim(hook: string, brief: string): string | null {
  const m = hook.match(CLAIM);
  if (!m) return null;
  return brief.toLowerCase().includes(m[0].toLowerCase()) ? null : m[0];
}

/** Normalise whatever the model returned. Totals and verdict are computed here, never trusted from the model. */
export function parseReview(raw: any, script: Script, provider: string, brief = "", checkedWith: "web" | "knowledge" = "knowledge"): Review {
  if (!raw || typeof raw !== "object" || !raw.scores) throw new Error("Invalid review JSON: missing scores");
  const ids = new Set(script.scenes.map(s => s.id));
  const scores = {} as Review["scores"];
  let total = 0;
  for (const [d, max] of Object.entries(DIMENSIONS) as [Dim, number][]) {
    // Backwards compatibility with older review JSON using `visual` (and missing `grounding_depth`).
    let e = raw.scores[d];
    if (!e && d === "visual_storytelling" && raw.scores.visual) e = raw.scores.visual;
    if (!e && d === "grounding_depth") {
      const sp = Number(raw.scores.specificity?.score);
      const ca = Number(raw.scores.causality?.score);
      if (Number.isFinite(sp) || Number.isFinite(ca)) {
        const avgPct = ((Number.isFinite(sp) ? sp / 15 : 0.6) + (Number.isFinite(ca) ? ca / 15 : 0.6)) / 2;
        e = { score: Math.round(avgPct * max), evidence: "derived from legacy review" };
      }
    }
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
    kind: (["invariant", "craft", "taste"].includes(i?.kind) ? i.kind : "craft") as IssueKind, keep: String(i?.keep ?? "").slice(0, 300),
  })).filter((i: ReviewIssue) => i.fix).map((i: ReviewIssue) => (i.kind === "taste" && SEV.indexOf(i.severity) < 2 ? { ...i, severity: "minor" as Severity } : i));
  const ST = ["verified", "false", "unverified", "internal", "fiction"];
  const claims: Claim[] = (Array.isArray(raw.claims) ? raw.claims : []).slice(0, 40).map((c: any) => ({
    scene: typeof c?.scene === "string" && ids.has(c.scene) ? c.scene : null,
    text: String(c?.text ?? "").slice(0, 300), status: ST.includes(c?.status) ? c.status : "unverified", basis: String(c?.basis ?? "").slice(0, 300),
    quote: String(c?.quote ?? "").slice(0, 400), audited: c?.audited === true,
    sources: (Array.isArray(c?.sources) ? c.sources : []).map(String).filter((u: string) => /^https:\/\//.test(u)).slice(0, 3),
  })).map((c: Claim) => (c.status === "verified" && checkedWith === "web" && (!c.sources?.length || !c.audited) ? { ...c, status: "unverified" as const, basis: c.sources?.length ? "source was not confirmed by the audit" : "no source cited" } : c)).filter((c: Claim) => c.text);
  // Facts are checked before anything passes: every false or unverified claim becomes a blocker.
  for (const c of claims) {
    if (c.status !== "false" && c.status !== "unverified") continue;
    issues.push({ kind: "invariant", keep: "", severity: "blocker", scene: c.scene, field: "narration", evidence: c.text,
      impact: c.status === "false" ? `Factually wrong: ${c.basis}` : `Could not be verified: ${c.basis || "no basis given"}`,
      fix: c.status === "false" ? `Correct or remove this claim: "${c.text}"` : `Remove "${c.text}" or restate it as something you can stand behind, without the unverifiable detail.`, rule: "facts are checked before posting" });
  }
  if (script.format === "howto" && checkedWith !== "web" && !claims.length && !issues.some(i => i.rule === "facts are checked before posting"))
    issues.push({ kind: "invariant", keep: "", severity: "blocker", scene: null, field: "structure", evidence: "no fact check returned", impact: "The reviewer did not list or check any factual claims, so nothing here is verified.", fix: "Run the review again and check each factual claim.", rule: "facts are checked before posting" });
  issues.sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity));
  const overfit = (Array.isArray(raw.overfit) ? raw.overfit : []).filter((o: any) => o?.tag && o?.evidence).map((o: any) => ({ tag: String(o.tag), evidence: String(o.evidence).slice(0, 300) }));
  const needsSource = (c: Claim) => c.status !== "fiction" && c.status !== "internal";
  const unchecked = checkedWith !== "web" && (claims.some(needsSource) || script.format === "howto"); // real-world claims never pass on memory alone
  const verdict = total >= 75 && !issues.some(i => i.severity === "blocker") && !unchecked ? "PASS" : "REVISE";
  return { at: new Date().toISOString(), scriptHash: hashOf(script), provider, scores, total, verdict, issues, overfit, claims, factCheck: checkedWith, needsWebCheck: unchecked };
}

/**
 * Honor the user's explicit LLM setting and provider order across the entire pipeline (including review/judging).
 * Only when set to "auto" (or empty) do we prefer an alternate provider so the judge isn't grading its own homework.
 */
export function judgeSetting(pr: Project, script: Script): string {
  const setting = (pr.config.providers.llm ?? "").trim();
  if (setting && setting !== "auto") return setting;
  const author = listHistory(pr).at(-1)?.reason.match(/with ([\w-]+)/)?.[1];
  const chain = resolveChain(setting).map(p => p.id);
  if (!author || chain.length < 2 || !chain.includes(author)) return setting;
  return [...chain.filter(id => id !== author), author].join(",");
}

export async function judgeScript(pr: Project, script: Script, setting = judgeSetting(pr, script), opts: { web?: boolean } = {}): Promise<Review> {
  const { detectNarrativeMode, targetRangeOf } = await import("../pipeline/blueprint.ts");
  const { extractStyleGrammar, styleGrammarBrief } = await import("../styles/grammar.ts");
  const rubric = readFileSync(join(ROOT, "formats", "rubric.md"), "utf8");
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ topic: string; notes?: string; narrativeMode?: "teaching" | "documentary" | "story"; durationSeconds?: number }>(pr.p("brief.json")) : { topic: "" };
  const briefText = `${brief.topic} ${brief.notes ?? ""}`;
  const mode = detectNarrativeMode(pr.format.id, brief.topic, brief.notes, brief.narrativeMode);
  const range = targetRangeOf(pr, brief);
  const grammar = extractStyleGrammar(pr.style, briefText);
  const user = `FORMAT: ${pr.format.label} (mode: ${mode.toUpperCase()}, target ${range[0]}-${range[1]}s)\nTOPIC: ${brief.topic}\n${brief.notes ? `NOTES: ${brief.notes}\n` : ""}${pr.style ? `\n${styleGrammarBrief(grammar)}\n` : ""}\nSCRIPT:\n${JSON.stringify(script, null, 2)}\n\nReturn ONLY the review JSON.`;
  const r = await completeJson(setting, { system: rubric, user, mock: () => mockReview(script) }, raw => { parseReview(raw, script, "?", briefText); return raw as any; });
  let checkedWith: "web" | "knowledge" = "knowledge";
  const raw = r.value;
  if (opts.web !== false) {
    try {
      // Facts come from the sentence ledger: each spoken sentence checked once on the web, never re-rolled.
      const { ledger, web } = await ensureLedger(pr, script);
      if (web) {
        raw.claims = factDebt(script, ledger).items.filter(x => x.status !== "none").map(x => {
          const e = ledger[x.key];
          return { scene: x.scene, text: x.text, status: x.status === "unchecked" ? "unverified" : x.status, basis: e?.basis ?? "", sources: e?.sources ?? [], quote: e?.quote ?? "", audited: x.status === "verified" };
        });
        checkedWith = "web";
      }
    } catch (e: any) { log.warn(`web fact check unavailable (${String(e.message).replace(/\s+/g, " ").slice(0, 200)}); facts were not checked`); }
  }
  return parseReview(raw, script, r.provider, briefText, checkedWith);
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
  const cl = r.claims.filter(c => c.status !== "fiction" && c.status !== "internal");
  if (cl.length) log.info(`fact check (${r.factCheck === "web" ? "web sources" : "model knowledge only"}): ${cl.filter(c => c.status === "verified").length} verified, ${cl.filter(c => c.status === "false").length} false, ${cl.filter(c => c.status === "unverified").length} unverified`);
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
  const keep = r.issues.filter(i => i.kind !== "taste" && SEV.indexOf(i.severity) <= SEV.indexOf(minSeverity));
  const scenes = [...new Set(keep.map(i => i.scene).filter(Boolean) as string[])];
  const global = keep.some(i => !i.scene);
  return {
    count: keep.length, scenes, allowGlobal: global,
    instruction: keep.length ? "Fix these review issues without changing anything else. When a claim cannot be verified, DELETE it and replace it with a concrete, filmable beat (an action, object or on-screen text that makes no factual assertion). Never add new numbers, percentages, causes or effects, and never reword a claim into another unverified claim.\n" + keep.map((i, n) => `${n + 1}. [${i.scene ?? "global"}/${i.field}] ${i.fix}${i.keep ? ` (keep: ${i.keep})` : ""}`).join("\n") : "",
  };
}
