import { writeFileSync } from "node:fs";
import { log, readJson, writeJson } from "../lib/util.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";
import { loadLedger } from "../engine/ledger.ts";
import { loadEvidence } from "../engine/evidence.ts";
import { loadReview } from "../engine/review.ts";

function deduplicateUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  return urls.filter(u => {
    if (seen.has(u)) return false;
    seen.add(u);
    return true;
  });
}

function toHttpUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : null;
}

export function metaStage(pr: Project, force = false) {
  if (!force && isFresh(pr, "meta")) return log.ok("publish kit up to date");
  log.step("publish metadata");
  const s = readJson<Script>(pr.p("script.json"));
  const tag = (x: string) => "#" + x.replace(/[^a-z0-9]/gi, "");
  const base = pr.format.id === "howto" ? ["howto", "tips", "learnontiktok"] : pr.format.id === "mythic" ? ["mythology", "folklore", "legend"] : ["story", "animation", "storytime"];
  const hashtags = ["#Shorts", ...base.map(tag), tag(pr.config.channel.niche)].filter((v, i, a) => v.length > 2 && a.indexOf(v) === i).slice(0, 5);
  const disclosure = s.realisticAI || pr.format.requiresAIDisclosure
    ? "Created with AI-generated visuals. Story based on public-domain folklore / original fiction."
    : "";

  // Collect source URLs from ledger (keyed map), evidence, and review claims, deduplicated
  const ledgerEntries = Object.values(loadLedger(pr));
  const review = loadReview(pr);
  const sourceUrls = deduplicateUrls([
    ...ledgerEntries.flatMap(e => [...(e.sources ?? []), e.basis]),
    ...loadEvidence(pr).map(e => e.url),
    ...(review?.claims ?? []).flatMap(c => [...(c.sources ?? []), c.basis]),
  ].map(toHttpUrl).filter((u): u is string => u !== null));

  const meta = {
    title: s.title.length <= 70 ? s.title : s.title.slice(0, 67) + "…",
    description: [s.hook, "", s.cta, "", disclosure, hashtags.join(" ")].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n").trim(),
    hashtags,
    pinnedComment: s.cta,
    altOrSyntheticDisclosureRequired: Boolean(disclosure),
    checklist: [
      "Upload the MP4 from out/ — vertical 9:16, < 60s",
      disclosure ? "Turn ON the 'altered or synthetic content' disclosure (YouTube) / 'AI-generated content' label (TikTok, Instagram)" : "No synthetic-realism disclosure needed (still label AI voice if the platform asks)",
      "Post the pinned comment, reply to the first 10 comments within the hour",
      "Check retention graph after 48h: where is the first big drop? Fix the hook or scene there next time",
    ],
    sources: sourceUrls.length ? sourceUrls : undefined,
  };
  writeJson(pr.p("out", "publish.json"), meta);
  writeFileSync(pr.p("out", "publish.md"), `# ${meta.title}\n\n${meta.description}\n\n## Pinned comment\n${meta.pinnedComment}\n\n## Checklist\n${meta.checklist.map(c => `- [ ] ${c}`).join("\n")}\n${meta.sources ? `\n## Sources\n${meta.sources.map((u: string) => `- ${u}`).join("\n")}` : ""}`);
  record(pr, "meta", nodeInputs(pr, "meta"));
  log.ok("out/publish.md + publish.json");
}
