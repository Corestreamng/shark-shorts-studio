/**
 * Zero-dependency web search & page reader used as a resilient fallback whenever
 * the configured AI provider lacks built-in web search or rejects web tools (e.g. free-tier Gemini 429).
 */
export interface WebSnippet {
  title: string;
  url: string;
  snippet: string;
}

const UA = "SharkShortsStudio/1.0 (+https://github.com/Corestreamng/shark-shorts-studio)";

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchTextSafe(url: string, timeoutMs = 4500): Promise<string | null> {
  try {
    // A hosted render worker has no internet of its own; the service reads public pages for it.
    const proxy = process.env.STUDIO_WEB_PROXY;
    const res = await fetch(proxy ? `${proxy}?url=${encodeURIComponent(url)}` : url, {
      headers: { "user-agent": UA, accept: "application/json, text/html;q=0.9, */*;q=0.8" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function searchWikipedia(query: string, limit = 4): Promise<WebSnippet[]> {
  const clean = query.replace(/\s+/g, " ").trim().slice(0, 180);
  if (!clean) return [];
  const raw = await fetchTextSafe(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(clean)}&srlimit=${limit}&format=json&utf8=1`);
  if (!raw) return [];
  try {
    const j = JSON.parse(raw) as { query?: { search?: { title?: string; snippet?: string }[] } };
    const hits = j.query?.search ?? [];
    const out: WebSnippet[] = [];
    for (const h of hits.slice(0, limit)) {
      const title = String(h.title ?? "").trim();
      if (!title) continue;
      const sumRaw = await fetchTextSafe(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`, 3500);
      let extract = stripHtml(String(h.snippet ?? ""));
      let url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
      if (sumRaw) {
        try {
          const sj = JSON.parse(sumRaw) as { extract?: string; content_urls?: { desktop?: { page?: string } } };
          if (typeof sj.extract === "string" && sj.extract.trim()) extract = sj.extract.trim();
          if (typeof sj.content_urls?.desktop?.page === "string" && /^https:\/\//.test(sj.content_urls.desktop.page)) {
            url = sj.content_urls.desktop.page;
          }
        } catch { /* keep search hit */ }
      }
      if (extract) out.push({ title, url, snippet: extract.slice(0, 1200) });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchDuckDuckGo(query: string, limit = 4): Promise<WebSnippet[]> {
  const clean = query.replace(/\s+/g, " ").trim().slice(0, 180);
  if (!clean) return [];
  const html = await fetchTextSafe(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean)}`, 4500);
  if (!html || /anomaly\.js|challenge|captcha/i.test(html)) return [];
  const out: WebSnippet[] = [];
  const blockRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/span>)?/gi;
  for (const m of html.matchAll(blockRe)) {
    let href = m[1] ?? "";
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { /* leave as is */ } }
    if (!/^https:\/\/[^\s]+$/.test(href)) continue;
    const title = stripHtml(m[2] ?? "");
    const snippet = stripHtml(m[3] ?? m[4] ?? "");
    if (title && snippet) out.push({ title, url: href, snippet: snippet.slice(0, 800) });
    if (out.length >= limit) break;
  }
  return out;
}

const QUERY_STOP = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "about", "how", "what", "why", "when", "where",
  "who", "steps", "step", "baby", "real", "two", "three", "four", "five", "six", "seven", "eight", "one",
  "example", "examples", "guide", "tutorial", "explain", "explained", "simple", "easy", "quick", "short",
  "video", "solve", "solving", "using", "make", "ways", "tips", "tricks", "story", "history", "best", "know",
]);

/** Extract meaningful topic keywords for snippet relevance checks (keeps short math acronyms like pde/ode/dna/mri). */
export function topicKeywords(query: string): string[] {
  const raw = query.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (const w of raw) {
    if (QUERY_STOP.has(w)) continue;
    if (w.length >= 3) out.add(w);
    if (w.length >= 4 && w.endsWith("s") && !w.endsWith("ss")) out.add(w.slice(0, -1));
  }
  return [...out];
}

/**
 * Filter web snippets to those actually relevant to the topic query, preventing completely unrelated hits
 * (e.g. a deep-learning paper returned for a PDE heat/wave equation query) from poisoning evidence/ledger.
 */
export function filterRelevantSnippets(query: string, snippets: WebSnippet[], minMatches = 1): WebSnippet[] {
  const keys = topicKeywords(query);
  if (!keys.length) return snippets;
  const need = Math.min(minMatches, keys.length);
  return snippets.filter(s => {
    const hay = `${s.title} ${s.snippet}`.toLowerCase();
    let hits = 0;
    for (const k of keys) {
      if (new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(hay)) {
        hits++;
        if (hits >= need) return true;
      }
    }
    return false;
  });
}

/** Search Wikipedia + DuckDuckGo HTML for authoritative snippets & HTTPS URLs cleanly. */
export async function searchWebSnippets(query: string, max = 6): Promise<WebSnippet[]> {
  const [wiki, ddg] = await Promise.all([searchWikipedia(query, Math.ceil(max / 2)), searchDuckDuckGo(query, max)]);
  const seen = new Set<string>();
  const merged: WebSnippet[] = [];
  for (const item of [...wiki, ...ddg]) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    merged.push(item);
    if (merged.length >= max) break;
  }
  // Drop completely unrelated search hits before they reach evidence.json or ledger.json.
  return filterRelevantSnippets(query, merged, 1);
}

/** Fetch an authoritative HTTPS page directly when auditing citations without native AI web tools. */
export async function fetchPageExcerpt(url: string, maxChars = 4000): Promise<string | null> {
  if (!/^https:\/\/[^\s]+$/.test(url)) return null;
  const html = await fetchTextSafe(url, 4500);
  if (!html) return null;
  const text = stripHtml(html);
  return text.length >= 40 ? text.slice(0, maxChars) : null;
}

export function formatWebContext(snippets: WebSnippet[]): string {
  return snippets.map((s, i) => `[Source ${i + 1}] ${s.title}\nURL: ${s.url}\nExcerpt: ${s.snippet}`).join("\n\n");
}
