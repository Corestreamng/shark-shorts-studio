/**
 * Platform smoke test: proves this machine can run the whole engine end to end
 * (script → real local voice → visuals → HyperFrames compose → MP4 render), on Linux, macOS and Windows.
 *
 * It uses the offline mock script writer so it runs in CI without an AI login. It tests the PLATFORM,
 * not quality: quality is judged only by live runs against a real model (see README → Quality).
 *
 *   node scripts/smoke.ts            # needs `npm run setup` first (the voice)
 *   SMOKE_TTS=silent node scripts/smoke.ts   # skip the voice
 */
import { existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

process.env.STUDIO_LLM = "mock";
process.env.STUDIO_TTS = process.env.SMOKE_TTS ?? "kokoro";
process.env.STUDIO_IMAGE = "placeholder";

const { createProject } = await import("../src/engine/brief.ts");
const { openProject } = await import("../src/project.ts");
const { ROOT } = await import("../src/lib/util.ts");
const { scriptStage } = await import("../src/pipeline/script.ts");
const { voiceStage } = await import("../src/pipeline/voice.ts");
const { visualsStage } = await import("../src/pipeline/visuals.ts");
const { composeStage } = await import("../src/pipeline/compose.ts");
const { renderStage } = await import("../src/pipeline/render.ts");

const slug = createProject({ format: "howto", topic: `platform smoke test ${process.platform} ${Date.now()}` });
const pr = openProject(slug);
const t0 = Date.now();
try {
  await scriptStage(pr, true);
  await voiceStage(pr, true);
  await visualsStage(pr, true);
  await composeStage(pr, true);
  await renderStage(pr, true);
  const mp4 = pr.p("out", `${slug}.mp4`);
  if (!existsSync(mp4)) throw new Error("no MP4 was rendered");
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", mp4], { encoding: "utf8" });
  const j = JSON.parse(probe.stdout);
  const v = j.streams.find((s: any) => s.codec_type === "video");
  const a = j.streams.find((s: any) => s.codec_type === "audio");
  const dur = Number(j.format.duration);
  const problems = [
    !v && "no video stream", v && (v.width !== 1080 || v.height !== 1920) && `resolution ${v.width}x${v.height}`,
    !a && "no audio stream", !(dur > 3) && `duration ${dur}s`,
  ].filter(Boolean);
  if (problems.length) throw new Error(problems.join("; "));
  console.log(`\nSMOKE OK (${process.platform}/${process.arch}): ${v.width}x${v.height}, ${dur.toFixed(1)}s, voice=${process.env.STUDIO_TTS}, in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
} finally {
  if (!process.env.SMOKE_KEEP) rmSync(join(ROOT, "projects", slug), { recursive: true, force: true });
}
