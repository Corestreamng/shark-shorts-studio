/**
 * Web fact check. Takes the factual claims a review extracted and checks each one against sources found on the live web.
 * A claim only counts as verified when at least one https source is cited. Needs a web-capable AI (Claude Code).
 */
import { completeJson, resolveChain } from "../providers/llm.ts";
import type { Claim } from "./review.ts";

export const canCheckWeb = (setting: string) => resolveChain(setting).some(p => p.web);

const SYSTEM = `You are a fact checker for short videos. For EACH numbered claim, search the web and read at least one authoritative source (official documentation, manufacturer, government, standards body, peer-reviewed or well-established reference). Do not rely on memory alone.
Status:
- "verified": a source you actually opened supports the substance of the claim. Any number in the claim must match the source exactly; the wording need not. Put the source URL(s) in sources.
- "false": sources contradict it, or it is a common myth. Say what is actually true in basis.
- "unverified": you could not find a source for the exact wording, or sources disagree, or it varies by device/context in a way the claim ignores. Say what is missing.
Never mark "verified" without a URL you used. Prefer "unverified" over a guess.
For "verified" also give quote: the exact sentence from the page that supports the claim.
Return ONLY JSON: {"results":[{"index":0,"status":"verified|false|unverified","basis":"one sentence","sources":["https://..."],"quote":"exact sentence from the source"}]}`;

export interface Checked { index: number; status: Claim["status"]; basis: string; sources: string[]; quote?: string }

export function parseChecked(raw: any, n: number): Checked[] {
  const rs = raw?.results;
  if (!Array.isArray(rs)) throw new Error("Invalid fact check JSON: missing results");
  return rs.map((r: any) => {
    const sources = (Array.isArray(r?.sources) ? r.sources : []).map(String).filter((u: string) => /^https:\/\/[^\s]+$/.test(u)).slice(0, 3);
    let status = ["verified", "false", "unverified"].includes(r?.status) ? r.status : "unverified";
    const quote = String(r?.quote ?? "").slice(0, 400);
    if (status === "verified" && (!sources.length || quote.length < 12)) status = "unverified"; // no source or no quoted evidence, no verification
    return { index: Number(r?.index), status, basis: String(r?.basis ?? "").slice(0, 300), sources, quote };
  }).filter((r: Checked) => Number.isInteger(r.index) && r.index >= 0 && r.index < n);
}

/** Checks claims in small batches; returns the claims with web-backed status and sources. */
export const claimKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9% ]+/g, " ").replace(/\s+/g, " ").trim();

export async function factCheck(setting: string, claims: Claim[], context: string, audit = true, cache: Record<string, Claim> = {}): Promise<Claim[]> {
  const out = claims.map(c => ({ ...c }));
  // Results already established for this exact wording are reused, so a re-review never flips a settled fact.
  for (const c of out) { const hit = cache[claimKey(c.text)]; if (hit && c.status !== "fiction" && c.status !== "internal") Object.assign(c, { status: hit.status, basis: hit.basis, sources: hit.sources, quote: hit.quote, audited: hit.audited }); }
  const todo = out.map((c, i) => ({ c, i })).filter(x => x.c.status !== "fiction" && x.c.status !== "internal" && !cache[claimKey(x.c.text)]);
  for (let k = 0; k < todo.length; k += 5) {
    const batch = todo.slice(k, k + 5);
    const user = `Context: ${context}\n\nClaims:\n${batch.map((x, n) => `${n}. ${x.c.text}`).join("\n")}\n\nReturn ONLY the JSON.`;
    const r = await completeJson(setting, { system: SYSTEM, user, web: true }, raw => parseChecked(raw, batch.length));
    for (const res of r.value) {
      const target = batch[res.index].c;
      target.status = res.status; target.basis = res.basis || target.basis; target.sources = res.sources; target.quote = res.quote;
    }
    for (const x of batch) if (!x.c.sources) { x.c.status = "unverified"; x.c.basis = x.c.basis || "the fact checker returned no result for this claim"; }
  }
  return audit ? auditSources(setting, out, cache) : out;
}

const AUDIT = `You audit citations. For each item, OPEN the URL and read the page. Decide whether the page itself states the same substance as the claim (same facts; any number must match exactly). Different wording is fine. Something merely related, or a different effect or setting, is not.
Return ONLY JSON: {"results":[{"index":0,"supports":true,"quote":"exact sentence on the page","note":"why not, if false"}]}
"supports" is true only if you can quote a sentence that backs the claim. If the page cannot be opened, or says something different, or only hints at it, supports is false.`;

/** Second, independent pass: a fresh session re-opens every cited page and must quote it. Unsupported verifications are downgraded. */
export async function auditSources(setting: string, claims: Claim[], cache: Record<string, Claim> = {}): Promise<Claim[]> {
  const out = claims.map(c => ({ ...c }));
  const todo = out.map((c, i) => ({ c, i })).filter(x => x.c.status === "verified" && x.c.sources?.length && !cache[claimKey(x.c.text)]);
  for (let k = 0; k < todo.length; k += 5) {
    const batch = todo.slice(k, k + 5);
    const user = batch.map((x, n) => `${n}. CLAIM: ${x.c.text}\n   URL: ${x.c.sources![0]}`).join("\n");
    try {
      const r = await completeJson(setting, { system: AUDIT, user: `${user}\n\nReturn ONLY the JSON.`, web: true }, raw => {
        if (!Array.isArray((raw as any)?.results)) throw new Error("Invalid audit JSON: missing results");
        return (raw as any).results as { index: number; supports: boolean; quote?: string; note?: string }[];
      });
      const seen = new Set<number>();
      for (const res of r.value) {
        const x = batch[Number(res.index)];
        if (!x) continue;
        seen.add(Number(res.index));
        if (res.supports === true && String(res.quote ?? "").length >= 12) x.c.audited = true;
        else { x.c.status = "unverified"; x.c.basis = `cited page does not clearly state this${res.note ? ` (${String(res.note).slice(0, 150)})` : ""}`; }
      }
      batch.forEach((x, n) => { if (!seen.has(n)) { x.c.status = "unverified"; x.c.basis = "source audit returned no result for this claim"; } });
    } catch { for (const x of batch) { x.c.status = "unverified"; x.c.basis = "source audit could not run"; } }
  }
  return out;
}
