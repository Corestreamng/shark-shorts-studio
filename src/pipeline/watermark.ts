/** Limits a hosted plan puts on a finished video. Self-host sets neither variable, so nothing changes there. */
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, readJson, run } from "../lib/util.ts";
import type { Project } from "../project.ts";
import type { Timing } from "../types.ts";

export const hasWatermark = () => process.env.STUDIO_WATERMARK === "1";

const words = (s: number) => { const m = Math.floor(s / 60), r = Math.round(s % 60); return [m ? `${m} minute${m > 1 ? "s" : ""}` : "", r || !m ? `${r} seconds` : ""].filter(Boolean).join(" "); };

/** Refuse before the slow work starts, in words the app can show as they are. */
export function checkLength(pr: Project) {
  const max = Number(process.env.STUDIO_MAX_SECONDS) || 0;
  if (!max || !existsSync(pr.p("timing.json"))) return;
  const total = readJson<Timing>(pr.p("timing.json")).total;
  if (total > max * 1.15) throw new Error(`This video is ${words(total)} long and your plan covers up to ${words(max)}. Shorten the script, then make the video again.`);
}

/** Draw the small credit line over the finished video. */
export function applyWatermark(video: string) {
  if (!hasWatermark()) return;
  const tmp = video.replace(/\.mp4$/, ".marked.mp4");
  log.info("adding the credit line…");
  run("ffmpeg", ["-v", "error", "-y", "-i", video, "-i", join(ROOT, "branding", "watermark.png"),
    "-filter_complex", "[1:v][0:v]scale2ref=w=iw*0.42:h=ow/mdar[m][v];[v][m]overlay=(W-w)/2:H-h-H*0.018",
    "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart",
    ...(process.env.STUDIO_RENDER_ON_DISK === "1" ? ["-threads", "2", "-filter_threads", "1", "-filter_complex_threads", "1"] : []), tmp]);
  renameSync(tmp, video);
}
