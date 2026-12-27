/**
 * One pipeline job in its own process: `node src/job.ts '{"slug":"…","stage":"build","force":false}'`.
 * The server runs jobs this way so long synchronous steps (render, voice, ffmpeg) never block its API.
 * Log lines go to stdout/stderr; the exit code is 0 = ok, 2 = finished but not ok, 1 = crashed.
 * stage "setup-voice" (no project) installs the local voice, for the app's "Install voice" button.
 */
import { openProject } from "./project.ts";
import { runStage } from "./engine/stages.ts";
import { loadEnv } from "./lib/util.ts";

loadEnv();
const a = JSON.parse(process.argv[2] ?? "{}");
try {
  if (a.stage === "setup-voice") {
    const { runSetup } = await import("./setup.ts");
    await runSetup(["--voice", "kokoro", "--app", "skip", ...(a.small ? ["--small"] : [])]);
    process.exit(0);
  }
  if (a.stage === "resource") {
    const { runResource } = await import("./resources.ts");
    await runResource(a.action === "remove" ? "remove" : "install", String(a.id ?? ""), a.params ?? {});
    process.exit(0);
  }
  if (a.stage === "move-data-dir") {
    const { moveDataDir } = await import("./resources.ts");
    await moveDataDir(String(a.to ?? ""), !!a.move);
    process.exit(0);
  }
  if (a.stage === "preview") {
    const { makePreview } = await import("./engine/preview.ts");
    const r = await makePreview(String(a.slug), a.preview);
    console.log(`PREVIEW ${r.key} ${r.type}`);   // the server and app read this line
    process.exit(0);
  }
  if (a.stage === "redraw") {
    const { redrawScene } = await import("./engine/pictures.ts");
    await redrawScene(openProject(String(a.slug)), String(a.id), a.params ?? {});
    process.exit(0);
  }
  if (a.stage === "stills") {
    const { captureStills } = await import("./engine/pictures.ts");
    await captureStills(openProject(String(a.slug)));
    process.exit(0);
  }
  const quality = a.quality === "draft" || a.quality === "looks" || a.quality === "delivery" ? a.quality : undefined;
  const r = await runStage(openProject(String(a.slug)), String(a.stage ?? "build"), { force: !!a.force, n: a.n, a: a.a, b: a.b, quality });
  if (a.stage === "visuals") {
    const { captureStills } = await import("./engine/pictures.ts");
    await captureStills(openProject(String(a.slug)));   // so the new pictures can be seen before the video is made
  }
  process.exit(r.ok === false ? 2 : 0);
} catch (e: any) {
  console.error(`✗ ${String(e?.message ?? e)}`);
  process.exit(1);
}
