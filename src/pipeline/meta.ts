import { existsSync, writeFileSync } from "node:fs";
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

const EDITABLE = ["title", "description", "pinnedComment"] as const;
type Kit = Record<string, any>;
const pick = (k: Kit) => Object.fromEntries(EDITABLE.map(f => [f, k[f]]));
const editsPath = (pr: Project) => pr.p("publish-edits.json");
const publishEdits = (pr: Project): Kit => (existsSync(editsPath(pr)) ? readJson<Kit>(editsPath(pr)) : {});

function writeKit(pr: Project, meta: Kit) {
  writeJson(pr.p("out", "publish.json"), meta);
  writeFileSync(pr.p("out", "publish.md"), `# ${meta.title}\n\n${meta.description}\n\n## Pinned comment\n${meta.pinnedComment}\n\n## Checklist\n${meta.checklist.map((c: string) => `- [ ] ${c}`).join("\n")}\n${meta.sources ? `\n## Sources\n${meta.sources.map((u: string) => `- ${u}`).join("\n")}` : ""}`);
}

/** The user's own wording for the post. It survives the kit being written again; an empty value goes back to ours. */
export function editPublishKit(pr: Project, changes: Kit) {
  const file = pr.p("out", "publish.json");
  if (!existsSync(file)) throw new Error("Make the video first: the publish kit is written with it.");
  const kit = readJson<Kit>(file);
  const written: Kit = kit.written ?? pick(kit);
  const edits = publishEdits(pr);
  for (const f of EDITABLE) {
    if (typeof changes[f] !== "string") continue;
    const v = changes[f].trim().slice(0, 5000);
    if (v && v !== written[f]) edits[f] = v; else delete edits[f];
  }
  writeJson(editsPath(pr), edits);
  writeKit(pr, { ...kit, ...written, written, ...edits });
}

export function metaStage(pr: Project, force = false) {
  if (!force && isFresh(pr, "meta")) return log.ok("publish kit up to date");
  log.step("publish metadata");
  const s = readJson<Script>(pr.p("script.json"));
  const tag = (x: string) => "#" + x.replace(/[^a-z0-9]/gi, "");
  const base = pr.format.id === "howto" ? ["howto", "tips", "learnontiktok"] : pr.format.id === "mythic" ? ["mythology", "folklore", "legend"]
    : pr.format.id === "explainer" ? ["explained", "howitworks", "learn"] : pr.format.id === "stickman" ? ["history", "science", "explained"] : ["story", "animation", "storytime"];
  const hashtags = ["#Shorts", ...base.map(tag), tag(pr.config.channel.niche)].filter((v, i, a) => v.length > 2 && v.toLowerCase() !== "#general" && a.indexOf(v) === i).slice(0, 5);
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
      "Upload the video file (vertical) and check the platform accepts its length",
      disclosure ? "Turn ON the 'altered or synthetic content' disclosure (YouTube) / 'AI-generated content' label (TikTok, Instagram)" : "No synthetic-realism disclosure needed (still label AI voice if the platform asks)",
      "Post the pinned comment, reply to the first 10 comments within the hour",
      "Check retention graph after 48h: where is the first big drop? Fix the hook or scene there next time",
    ],
    sources: sourceUrls.length ? sourceUrls : undefined,
  };
  writeKit(pr, { ...meta, written: pick(meta), ...publishEdits(pr) });
  record(pr, "meta", nodeInputs(pr, "meta"));
  log.ok("out/publish.md + publish.json");
}
