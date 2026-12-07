import { writeFileSync } from "node:fs";
import { log, readJson, writeJson } from "../lib/util.ts";
import { isFresh, nodeInputs, record } from "../engine/graph.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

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
  };
  writeJson(pr.p("out", "publish.json"), meta);
  writeFileSync(pr.p("out", "publish.md"), `# ${meta.title}\n\n${meta.description}\n\n## Pinned comment\n${meta.pinnedComment}\n\n## Checklist\n${meta.checklist.map(c => `- [ ] ${c}`).join("\n")}\n`);
  record(pr, "meta", nodeInputs(pr, "meta"));
  log.ok("out/publish.md + publish.json");
}
