/**
 * Sentence fact ledger: the single source of truth for facts.
 *
 * Every spoken sentence (hook + narration) is checked ONCE on the live web and the result is stored by its wording.
 * A sentence's status never gets re-rolled (that is what made earlier verdicts swing between runs); rewording a
 * sentence makes it a new sentence that must be checked on its own. "Fact debt" = sentences that are false or could
 * not be verified. The polish loop may never increase it.
 */
import { existsSync } from "node:fs";
import { log, readJson, writeJson } from "../lib/util.ts";
import { fetchPageExcerpt, formatWebContext, searchWebSnippets } from "../lib/web_research.ts";
import { completeJson, resolveChain } from "../providers/llm.ts";
import { canCheckWeb, claimKey } from "./factcheck.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export type FactStatus = "verified" | "false" | "unverified" | "none";
export interface LedgerEntry { text: string; status: FactStatus; basis: string; sources: string[]; quote: string; at: string }
export type Ledger = Record<string, LedgerEntry>;
export interface Sentence { key: string; text: string; scene: string | null; field: "hook" | "narration" }

export const splitSentences = (t: string) => t.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'(])/).map(s => s.trim()).filter(s => /[a-z0-9]/i.test(s));

/** Every distinct spoken sentence, in order. The hook usually repeats scene 1's opening line and is counted once. */
export function sentencesOf(s: Script): Sentence[] {
  const out: Sentence[] = [];
  const seen = new Set<string>();
  const push = (text: string, scene: string | null, field: Sentence["field"]) => {
    const key = claimKey(text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ key, text, scene, field });
  };
  for (const t of splitSentences(s.hook)) push(t, s.scenes[0]?.id ?? null, "hook");
  for (const sc of s.scenes) for (const t of splitSentences(sc.narration)) push(t, sc.id, "narration");
  return out;
}

export const ledgerPath = (pr: Project) => pr.p("ledger.json");
export const loadLedger = (pr: Project): Ledger => (existsSync(ledgerPath(pr)) ? readJson<Ledger>(ledgerPath(pr)) : {});

export interface Debt { total: number; false: number; unverified: number; unchecked: number; items: (Sentence & { status: FactStatus | "unchecked"; basis: string })[] }

export function factDebt(s: Script, ledger: Ledger): Debt {
  const items = sentencesOf(s).map(x => {
    const e = ledger[x.key];
    return { ...x, status: (e?.status ?? "unchecked") as FactStatus | "unchecked", basis: e?.basis ?? "" };
  });
  const n = (st: string) => items.filter(i => i.status === st).length;
  return { total: n("false") + n("unverified") + n("unchecked"), false: n("false"), unverified: n("unverified"), unchecked: n("unchecked"), items };
}

const CHECK = `You fact-check the spoken sentences of a short video. You get the whole script for context, then numbered sentences to judge.
For each sentence decide whether it asserts something about the real world, and if so check it on the web against authoritative sources (official documentation, manufacturer, government, standards body, well-established references). Do not rely on memory.
IMPORTANT: If the retrieved web excerpts are NOT about this sentence's domain/topic, do NOT mark the sentence "false" or "unverified" solely because an unrelated page did not mention it; flag the missing domain source clearly in basis. For standard deductive math/physics identities or textbook definitions (e.g. separation of variables, ODE vs PDE, trig/exponential rules), verify mathematical correctness directly.
status:
- "none": no checkable real-world assertion. Pure instructions without a claimed effect ("Open Settings, then Battery."), questions, calls to action, jokes, story/fiction content, and statements about the video itself ("Here are five fixes." when the video shows five) are "none". BUT an instruction that names a real menu, setting or product asserts that it exists under that name: check that.
- "verified": a page you opened supports the substance (any number must match exactly). Give sources and quote (an exact sentence from the page).
- "false": sources contradict it, or it is a known myth. Say what is true in basis.
- "unverified": you could not confirm it, sources disagree, or it only holds on some devices/versions and the sentence does not say so.
Never mark "verified" without a URL and quote. Prefer "unverified" to a guess.
Return ONLY JSON: {"results":[{"index":0,"status":"none|verified|false|unverified","basis":"one sentence","sources":["https://..."],"quote":"..."}]}`;

const AUDIT = `You audit citations. For each item OPEN the URL and read the page. supports=true only if the page itself states the same substance as the sentence (same facts; any number must match exactly) and you can quote it. Related-but-different, unopenable, or only hinted means false.
Return ONLY JSON: {"results":[{"index":0,"supports":true,"quote":"exact sentence on the page","note":"why not"}]}`;

type Raw = { index: number; status: string; basis?: string; sources?: unknown; quote?: string };

export function parseCheck(raw: any, n: number) {
  if (!Array.isArray(raw?.results)) throw new Error("Invalid fact check JSON: missing results");
  return (raw.results as Raw[]).map(r => {
    const sources = (Array.isArray(r?.sources) ? r.sources : []).map(String).filter((u: string) => /^https:\/\/\S+$/.test(u)).slice(0, 3);
    const quote = String(r?.quote ?? "").slice(0, 400);
    let status: FactStatus = (["none", "verified", "false", "unverified"] as const).includes(r?.status as any) ? (r.status as FactStatus) : "unverified";
    if (status === "verified" && (!sources.length || quote.length < 12)) status = "unverified";
    return { index: Number(r?.index), status, basis: String(r?.basis ?? "").slice(0, 300), sources, quote };
  }).filter(r => Number.isInteger(r.index) && r.index >= 0 && r.index < n);
}

/**
 * Make sure every sentence of `s` has a ledger entry. Only sentences never seen before cost an AI call.
 * Verified results must survive an independent citation audit before they are written.
 */
export async function ensureLedger(pr: Project, s: Script, o: { recheck?: boolean } = {}): Promise<{ ledger: Ledger; checked: number; web: boolean }> {
  const ledger = loadLedger(pr);
  const setting = pr.config.providers.llm;
  const chain = resolveChain(setting);
  const todo = sentencesOf(s).filter(x => o.recheck || !ledger[x.key]);
  if (!todo.length) return { ledger, checked: 0, web: true };
  if (!chain.length || (chain.length === 1 && chain[0].id === "mock")) return { ledger, checked: 0, web: false };
  const brief = existsSync(pr.p("brief.json")) ? readJson<{ topic: string; notes?: string }>(pr.p("brief.json")) : { topic: "" };
  const context = `FORMAT: ${pr.format.label}\nTOPIC: ${brief.topic}${brief.notes ? `\nNOTES: ${brief.notes}` : ""}\nFULL SCRIPT (context only):\n${[s.hook, ...s.scenes.map(x => `[${x.id}] ${x.narration}`)].join("\n")}`;
  log.info(`fact-checking ${todo.length} new sentence(s) on the web…`);
  const now = new Date().toISOString();
  let nativeWeb = canCheckWeb(setting);
  for (let k = 0; k < todo.length; k += 8) {
    const batch = todo.slice(k, k + 8);
    let r: Awaited<ReturnType<typeof completeJson<ReturnType<typeof parseCheck>>>> | null = null;
    if (nativeWeb) {
      try {
        r = await completeJson(setting, { system: CHECK, user: `${context}\n\nSENTENCES:\n${batch.map((x, i) => `${i}. ${x.text}`).join("\n")}\n\nReturn ONLY the JSON.`, web: true }, raw => parseCheck(raw, batch.length));
      } catch (e: any) {
        nativeWeb = false;
        log.warn(`provider web search unavailable (${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 140)}); improvising with HTTP search…`);
      }
    }
    if (!r) {
      const snippets = await searchWebSnippets(brief.topic || batch[0].text, 6);
      if (!snippets.length) return { ledger, checked: 0, web: false };
      r = await completeJson(setting, {
        system: CHECK,
        user: `${context}\n\nWEB SOURCES RETRIEVED FOR YOU (use ONLY these URLs & excerpts for verification):\n${formatWebContext(snippets)}\n\nSENTENCES:\n${batch.map((x, i) => `${i}. ${x.text}`).join("\n")}\n\nReturn ONLY the JSON.`,
        web: false,
      }, raw => parseCheck(raw, batch.length));
    }
    const got = new Map(r.value.map(v => [v.index, v]));
    const verified: { i: number; url: string }[] = [];
    batch.forEach((x, i) => {
      const v = got.get(i);
      ledger[x.key] = v ? { text: x.text, status: v.status, basis: v.basis, sources: v.sources, quote: v.quote, at: now }
        : { text: x.text, status: "unverified", basis: "the fact checker returned no result", sources: [], quote: "", at: now };
      if (v?.status === "verified") verified.push({ i, url: v.sources[0] });
    });
    if (verified.length) {
      try {
        let a: { value: { index: number; supports: boolean; quote?: string; note?: string }[] };
        if (nativeWeb) {
          a = await completeJson(setting, { system: AUDIT, user: verified.map((v, n) => `${n}. SENTENCE: ${batch[v.i].text}\n   URL: ${v.url}`).join("\n") + "\n\nReturn ONLY the JSON.", web: true }, raw => {
            if (!Array.isArray((raw as any)?.results)) throw new Error("Invalid audit JSON: missing results");
            return (raw as any).results as { index: number; supports: boolean; quote?: string; note?: string }[];
          });
        } else {
          const excerpts = await Promise.all(verified.map(v => fetchPageExcerpt(v.url)));
          a = await completeJson(setting, {
            system: AUDIT,
            user: verified.map((v, n) => `${n}. SENTENCE: ${batch[v.i].text}\n   URL: ${v.url}\n   PAGE EXCERPT: ${excerpts[n] ?? ledger[batch[v.i].key].quote}`).join("\n\n") + "\n\nReturn ONLY the JSON.",
            web: false,
          }, raw => {
            if (!Array.isArray((raw as any)?.results)) throw new Error("Invalid audit JSON: missing results");
            return (raw as any).results as { index: number; supports: boolean; quote?: string; note?: string }[];
          });
        }
        const ok = new Set(a.value.filter(x => x.supports === true && String(x.quote ?? "").length >= 12).map(x => Number(x.index)));
        verified.forEach((v, n) => {
          if (ok.has(n)) return;
          const e = ledger[batch[v.i].key];
          const note = a.value.find(x => Number(x.index) === n)?.note;
          Object.assign(e, { status: "unverified", basis: `cited page does not clearly state this${note ? ` (${String(note).slice(0, 150)})` : ""}` });
        });
      } catch { for (const v of verified) Object.assign(ledger[batch[v.i].key], { status: "unverified", basis: "citation audit could not run" }); }
    }
    writeJson(ledgerPath(pr), ledger);
  }
  return { ledger, checked: todo.length, web: true };
}

/**
 * Deterministic fix for fact debt: delete sentences that are false or unverified. No AI involved, so it cannot
 * introduce anything new. A scene is never emptied; if every sentence of a scene is in debt it is left for an AI fix.
 */
export function removeDebt(s: Script, ledger: Ledger): { script: Script; removed: { scene: string; text: string }[] } {
  const bad = (t: string) => { const st = ledger[claimKey(t)]?.status; return st === "false" || st === "unverified"; };
  const out: Script = JSON.parse(JSON.stringify(s));
  const removed: { scene: string; text: string }[] = [];
  for (const sc of out.scenes) {
    const parts = splitSentences(sc.narration);
    const keep = parts.filter(t => !bad(t));
    if (!keep.length || keep.length === parts.length) continue;
    for (const t of parts.filter(bad)) removed.push({ scene: sc.id, text: t });
    sc.narration = keep.join(" ");
  }
  const hookParts = splitSentences(out.hook);
  const hookKeep = hookParts.filter(t => !bad(t));
  if (hookKeep.length && hookKeep.length < hookParts.length) { out.hook = hookKeep.join(" "); removed.push({ scene: "hook", text: hookParts.filter(bad).join(" ") }); }
  else if (!hookKeep.length && bad(out.hook)) {
    // The hook is the scene-1 opening line; after deletion, scene 1's new first sentence becomes the hook.
    const first = splitSentences(out.scenes[0].narration)[0];
    if (first && !bad(first) && claimKey(first) !== claimKey(out.hook)) { removed.push({ scene: "hook", text: out.hook }); out.hook = first; }
  }
  return { script: out, removed };
}
