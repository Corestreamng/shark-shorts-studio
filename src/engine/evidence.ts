/**
 * Evidence pack: research BEFORE writing. For informational videos the writer may only assert facts that were read on
 * an authoritative page and quoted. Each evidence sentence is pre-seeded into the fact ledger as verified, so a script
 * that uses it verbatim costs no further checking and can't drift into unverifiable territory.
 */
import { existsSync } from "node:fs";
import { log, readJson, writeJson } from "../lib/util.ts";
import { fetchPageExcerpt, formatWebContext, searchWebSnippets } from "../lib/web_research.ts";
import { completeJson, resolveChain } from "../providers/llm.ts";
import { canCheckWeb, claimKey } from "./factcheck.ts";
import { loadLedger, ledgerPath } from "./ledger.ts";
import type { Project } from "../project.ts";

export interface Evidence { id: string; fact: string; url: string; quote: string; at: string }

export const evidencePath = (pr: Project) => pr.p("evidence.json");
export const loadEvidence = (pr: Project): Evidence[] => (existsSync(evidencePath(pr)) ? readJson<Evidence[]>(evidencePath(pr)) : []);
export const isFactual = (pr: Project) => pr.format.factual === true;

const RESEARCH = `You research facts for a short informational video. Search the web and OPEN authoritative pages (official documentation, the manufacturer, government, standards bodies, peer-reviewed or well-established references).
Return facts that the video could say, each as ONE plain spoken sentence (max 16 words, no hedging filler), plus the URL you read and an exact quote from that page that states it.
Only include a fact if the page you opened states it. Prefer fewer solid facts to many weak ones. Never invent numbers; include a number only if the page states that exact number.
Return ONLY JSON: {"facts":[{"fact":"...","url":"https://...","quote":"exact sentence from the page"}]}`;

const AUDIT = `You audit citations. For each item OPEN the URL. supports=true only if the page states the same substance as the fact (any number must match exactly) and you can quote it.
Return ONLY JSON: {"results":[{"index":0,"supports":true,"quote":"exact sentence"}]}`;

export function parseFacts(raw: any): { fact: string; url: string; quote: string }[] {
  if (!Array.isArray(raw?.facts)) throw new Error("Invalid research JSON: missing facts");
  return raw.facts.map((f: any) => ({ fact: String(f?.fact ?? "").trim(), url: String(f?.url ?? ""), quote: String(f?.quote ?? "").trim() }))
    .filter((f: any) => f.fact.length >= 8 && f.fact.split(/\s+/).length <= 24 && /^https:\/\/\S+$/.test(f.url) && f.quote.length >= 20);
}

/** Research facts about the topic (and optional focus statements), audit them, add them to the pack and the ledger. */
export async function research(pr: Project, focus: string[] = [], n = 8): Promise<Evidence[]> {
  const setting = pr.config.providers.llm;
  const chain = resolveChain(setting);
  if (!chain.length || (chain.length === 1 && chain[0].id === "mock")) return loadEvidence(pr);
  const brief = readJson<{ topic: string; notes?: string }>(pr.p("brief.json"));
  const have = loadEvidence(pr);
  log.info(`researching sources${focus.length ? ` for ${focus.length} statement(s)` : ""}…`);
  const user = `TOPIC: ${brief.topic}${brief.notes ? `\nNOTES: ${brief.notes}` : ""}\nFind up to ${n} facts.${focus.length ? `\nFocus on what is actually true about these statements (find the accurate version of each):\n${focus.map(f => `- ${f}`).join("\n")}` : ""}${have.length ? `\nAlready known (do not repeat):\n${have.map(e => `- ${e.fact}`).join("\n")}` : ""}\nReturn ONLY the JSON.`;

  let r: Awaited<ReturnType<typeof completeJson<ReturnType<typeof parseFacts>>>> | null = null;
  let usedHttpSearch = false;
  if (canCheckWeb(setting)) {
    try {
      r = await completeJson(setting, { system: RESEARCH, user, web: true }, parseFacts);
    } catch (e: any) {
      log.warn(`provider web search unavailable (${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 140)}); improvising with HTTP search…`);
    }
  }
  if (!r) {
    const query = focus.length ? `${brief.topic} ${focus[0]}` : brief.topic;
    const snippets = await searchWebSnippets(query, 6);
    if (!snippets.length) throw new Error("Web search unavailable and HTTP search returned no topic-relevant sources.");
    usedHttpSearch = true;
    r = await completeJson(setting, {
      system: RESEARCH,
      user: `${user}\n\nWEB SOURCES RETRIEVED FOR YOU (cite ONLY URLs and exact sentences from these excerpts):\n${formatWebContext(snippets)}`,
      web: false,
    }, parseFacts);
  }

  let facts = r.value.filter(f => !have.some(e => claimKey(e.fact) === claimKey(f.fact))).slice(0, n);
  if (facts.length) {
    try {
      let a: { value: { index: number; supports: boolean; quote?: string }[] };
      if (!usedHttpSearch && canCheckWeb(setting)) {
        a = await completeJson(setting, { system: AUDIT, user: facts.map((f, i) => `${i}. FACT: ${f.fact}\n   URL: ${f.url}`).join("\n") + "\n\nReturn ONLY the JSON.", web: true }, raw => {
          if (!Array.isArray((raw as any)?.results)) throw new Error("Invalid audit JSON: missing results");
          return (raw as any).results as { index: number; supports: boolean; quote?: string }[];
        });
      } else {
        const excerpts = await Promise.all(facts.map(f => fetchPageExcerpt(f.url)));
        a = await completeJson(setting, {
          system: AUDIT,
          user: facts.map((f, i) => `${i}. FACT: ${f.fact}\n   URL: ${f.url}\n   PAGE EXCERPT: ${excerpts[i] ?? f.quote}`).join("\n\n") + "\n\nReturn ONLY the JSON.",
          web: false,
        }, raw => {
          if (!Array.isArray((raw as any)?.results)) throw new Error("Invalid audit JSON: missing results");
          return (raw as any).results as { index: number; supports: boolean; quote?: string }[];
        });
      }
      const ok = new Set(a.value.filter(x => x.supports === true && String(x.quote ?? "").length >= 12).map(x => Number(x.index)));
      const dropped = facts.length - ok.size;
      facts = facts.filter((_, i) => ok.has(i));
      if (dropped) log.info(`audit dropped ${dropped} fact(s) the page did not clearly state`);
    } catch { facts = []; log.warn("citation audit could not run; no new facts were added"); }
  }
  const now = new Date().toISOString();
  const added: Evidence[] = facts.map((f, i) => ({ id: `e${have.length + i + 1}`, ...f, at: now }));
  const all = [...have, ...added];
  writeJson(evidencePath(pr), all);
  const ledger = loadLedger(pr);
  for (const e of added) ledger[claimKey(e.fact)] = { text: e.fact, status: "verified", basis: "researched and audited", sources: [e.url], quote: e.quote, at: now };
  writeJson(ledgerPath(pr), ledger);
  log.ok(`${added.length} sourced fact(s) added (${all.length} in the evidence pack)`);
  return all;
}

export function evidenceBlock(ev: Evidence[]): string {
  if (!ev.length) return "";
  return `EVIDENCE PACK — the ONLY real-world facts you may state. Say them in the video's own spoken voice (short and punchy), keeping the substance and any number exactly as given. You may give plain instructions (what to tap) when the menu or setting is named in the pack. Do NOT state any other fact, number, cause or effect.
${ev.map(e => `[${e.id}] ${e.fact}`).join("\n")}`;
}
