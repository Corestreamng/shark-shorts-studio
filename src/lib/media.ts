import { run } from "./util.ts";

export function probeDuration(file: string): number {
  const r = run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return parseFloat(r.stdout.trim());
}

export function probeVideo(file: string) {
  const r = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries",
    "stream=width,height,r_frame_rate", "-of", "json", file]);
  const s = JSON.parse(r.stdout).streams?.[0] ?? {};
  return { width: s.width as number, height: s.height as number, fps: s.r_frame_rate as string };
}

export function hasAudioStream(file: string) {
  const r = run("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file]);
  return r.stdout.trim().length > 0;
}

/** Integrated loudness via ffmpeg loudnorm analysis pass. */
export function measureLufs(file: string): number | null {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], { allowFail: true });
  const m = r.stderr.match(/\{[\s\S]*"input_i"\s*:\s*"(-?[\d.]+|-inf)"[\s\S]*?\}/);
  if (!m || m[1] === "-inf") return null;
  return parseFloat(m[1]);
}

export function makeSilence(out: string, seconds: number) {
  run("ffmpeg", ["-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", seconds.toFixed(3), "-c:a", "pcm_s16le", out]);
}
