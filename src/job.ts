/**
 * One pipeline job in its own process: `node src/job.ts '{"slug":"…","stage":"build","force":false}'`.
 * The server runs jobs this way so long synchronous steps (render, voice, ffmpeg) never block its API.
 * Log lines go to stdout/stderr; the exit code is 0 = ok, 2 = finished but not ok, 1 = crashed.
 * stage "setup-voice" (no project) installs the local voice, for the app's "Install voice" button.
 */
import { openProject } from "./project.ts";
import { runStage } from "./engine/stages.ts";

const a = JSON.parse(process.argv[2] ?? "{}");
try {
  if (a.stage === "setup-voice") {
    const { runSetup } = await import("./setup.ts");
    await runSetup(["--voice", "kokoro", "--app", "skip", ...(a.small ? ["--small"] : [])]);
    process.exit(0);
  }
  const r = await runStage(openProject(String(a.slug)), String(a.stage ?? "build"), { force: !!a.force, n: a.n, a: a.a, b: a.b });
  process.exit(r.ok === false ? 2 : 0);
} catch (e: any) {
  console.error(`✗ ${String(e?.message ?? e)}`);
  process.exit(1);
}
