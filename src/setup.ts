/**
 * `npm run setup`: everything a fresh clone or release download needs, on Linux, macOS or Windows.
 *
 *   npm run setup                  # Kokoro voice (≈340 MB) + the web app
 *   npm run setup -- --small       # half-size voice model (≈180 MB, same voices)
 *   npm run setup -- --voice none  # skip the local voice (e.g. you'll use ElevenLabs)
 *   npm run setup -- --app build   # build the web app with Flutter instead of downloading it
 *
 * Safe to re-run: finished steps are skipped, interrupted downloads resume, every file is sha256-checked.
 * Models and the Python environment live outside the repo (see src/lib/paths.ts; override with SHARK_SHORTS_STUDIO_DATA).
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, hasBin } from "./lib/util.ts";
import { IS_WIN, dataDir, kokoroFiles } from "./lib/paths.ts";
import { download } from "./lib/download.ts";
import { installKokoro } from "./resources.ts";

const say = (s: string) => console.log(s);
const ok = (s: string) => console.log(`  ✓ ${s}`);
const warn = (s: string) => console.log(`  ! ${s}`);

function sh(cmd: string, args: string[], opts: { cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: opts.cwd, shell: IS_WIN && /\.(cmd|bat)$|^npm$|^flutter$/.test(cmd) });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status})`);
}

async function setupKokoro(small: boolean) {
  say("▶ voice: Kokoro-82M (Apache-2.0, free for commercial use)");
  await installKokoro({ variant: small ? "small" : "full" }, say);

  // Prove it speaks before declaring success.
  const { synthesize } = await import("./providers/tts.ts");
  const t0 = Date.now();
  const v = await synthesize("kokoro", "Setup is complete. This is your new narrator.", join(dataDir(), "setup-check"), { voiceId: "", wordsPerSecond: 2.6, language: "en", kokoroVoice: "af_heart" });
  ok(`test sentence spoken: ${v.duration.toFixed(1)}s of audio in ${((Date.now() - t0) / 1000).toFixed(1)}s (${v.file})`);
}

async function setupApp(mode: string) {
  const web = join(ROOT, "app", "build", "web", "index.html");
  if (existsSync(web) && mode !== "build") return ok("web app already built");
  say("▶ studio app (web)");
  if (mode === "build" || (mode === "auto" && hasBin("flutter") && !process.env.CI)) {
    if (!hasBin("flutter")) throw new Error("--app build needs Flutter (https://docs.flutter.dev/get-started/install).");
    sh("flutter", ["build", "web", "--release", "--no-web-resources-cdn"], { cwd: join(ROOT, "app") });
    return ok("built with Flutter");
  }
  // No Flutter here: fetch the prebuilt app from the GitHub release that matches this version.
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  // Release sources, in order: SHARK_SHORTS_STUDIO_REPO, the repository in package.json, then listed mirrors.
  const norm = (u: string) => String(u).replace(/^git\+/, "").replace(/\.git$/, "").replace(/\/$/, "");
  const repos = [...new Set([process.env.SHARK_SHORTS_STUDIO_REPO ?? process.env.SHORTS_STUDIO_REPO, pkg.repository?.url ?? pkg.repository, ...(pkg.sharkShortsStudio?.releaseRepos ?? [])].filter(Boolean).map(r => norm(String(r)).replace(/^(?!https?:)/, "https://github.com/")))];
  if (!repos.length) return warn("no release source in package.json; build the app with --app build");
  const tgz = join(dataDir(), `shark-shorts-studio-web-${pkg.version}.tar.gz`);
  const errors: string[] = [];
  let got = false;
  for (const repo of repos) {
    // Releases made before the rename (v0.1.0, v0.1.1) used the older asset name.
    for (const [path, asset] of [`releases/download/v${pkg.version}`, "releases/latest/download"].flatMap(p => ["shark-shorts-studio-web.tar.gz", "shorts-studio-web.tar.gz"].map(a => [p, a]))) {
      try { await download(`${repo}/${path}/${asset}`, tgz, undefined, `web app (${repo.replace("https://github.com/", "")})`); got = true; break; }
      catch (e: any) { errors.push(`${repo}/${path}/${asset}: ${e.message}`); }
    }
    if (got) break;
  }
  if (!got) throw new Error(`no release has the web app yet (${errors.slice(-2).join("; ")})`);
  mkdirSync(join(ROOT, "app", "build"), { recursive: true });
  // Windows ships bsdtar as System32\tar.exe; a GNU tar earlier on PATH (Git Bash) misreads "C:\" as a remote host.
  const tar = IS_WIN ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  sh(tar, ["-xzf", tgz, "-C", join(ROOT, "app", "build")]);
  if (!existsSync(web)) throw new Error("the downloaded web app is missing index.html");
  ok("prebuilt web app installed");
}

export async function runSetup(argv: string[]) {
  const arg = (k: string, d: string) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
  const voice = arg("--voice", "kokoro"), app = arg("--app", "auto"), small = argv.includes("--small");
  say(`shark-shorts-studio setup · data folder: ${dataDir()}`);

  const [maj, min] = process.versions.node.split(".").map(Number);
  if (maj < 22 || (maj === 22 && min < 19)) throw new Error(`Node ${process.versions.node} is too old: install Node 22.19+ (https://nodejs.org).`);
  ok(`Node ${process.versions.node}`);
  if (!existsSync(join(ROOT, "node_modules", "hyperframes"))) { say("▶ npm install"); sh(IS_WIN ? "npm.cmd" : "npm", ["install"], { cwd: ROOT }); }
  ok("node packages");

  if (voice === "kokoro") await setupKokoro(small);
  else if (voice !== "none") warn(`unknown --voice ${voice} (kokoro | none)`);
  if (app !== "skip") await setupApp(app).catch(e => warn(`web app: ${e.message}. The CLI works without it; see README → The studio app.`));

  const { runDoctor } = await import("./lib/doctor.ts");
  const d = runDoctor();
  say("\n▶ check");
  for (const c of d.checks) console.log(`  ${c.ok ? "✓" : c.required ? "✗" : "!"} ${c.label}${c.ok ? "" : ` — ${c.hint}`}`);
  say(d.ready ? "\nReady. Next: npm run new -- explainer \"why the sky is blue\"   (or npm run serve for the app)"
    : "\nAlmost: fix the ✗ items above, then run npm run doctor.");
  if (voice === "kokoro" && kokoroFiles()) {
    const tts = d.resolved.tts;
    say(tts === "kokoro" ? "Voice: Kokoro (Settings → Voice to pick a narrator and hear it)."
      : `Voice: your settings use "${tts}". To switch to Kokoro: Settings → Voice → Kokoro, or set providers.tts to "kokoro" in config/studio.local.json.`);
  }
}

if (process.argv[1]?.endsWith("setup.ts")) {
  runSetup(process.argv.slice(2)).catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
}
