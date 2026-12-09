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
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawnSync } from "node:child_process";
import { ROOT, hasBin } from "./lib/util.ts";
import { IS_WIN, dataDir, kokoroFiles, venvBin, venvDir, voicesDir } from "./lib/paths.ts";
import { bundled, toolEnv } from "./lib/runtime.ts";

/** Kokoro-82M v1.0 (Apache-2.0), ONNX export pinned to one Hugging Face commit. */
const KOKORO_REV = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";
const KOKORO_BASE = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/${KOKORO_REV}`;
const KOKORO_MODELS = {
  full: { src: "onnx/model.onnx", as: "kokoro-v1.0.onnx", sha: "8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb", mb: 326 },
  small: { src: "onnx/model_fp16.onnx", as: "kokoro-v1.0.fp16.onnx", sha: "ba4527a874b42b21e35f468c10d326fdff3c7fc8cac1f85e9eb6c0dfc35c334a", mb: 163 },
};
/** English voices (American af_/am_, British bf_/bm_). */
export const KOKORO_VOICES: Record<string, string> = {
  af_alloy: "c4a6b876047fd7fb472edf4ebd63cfac7c3b958a7cae7c106e8f038ca6308c45", af_aoede: "4a004c33430762e2461eedb2013fad808ef4ab3121f5300f554476caf58d8361",
  af_bella: "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b", af_heart: "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b",
  af_jessica: "a240a5e3c15b43563d6e923bdca8ef5613a23471d9b77653694012435df23bd8", af_kore: "9be5221b6a941c04b561959b8ff0b06e809444dcc4ab7e75a7b23606f691819e",
  af_nicole: "cd2191ab31b914ed7b318416b0e4440fdf392ddad9106a060819aa600a64f59a", af_nova: "18778272caa0d0eebaea251c35fd635f038434f9eee5e691d02a174bd328414f",
  af_river: "00a2bcf82b1d86e8f19902ede58c65ccf6c0e43b44b7d74fad54e5d8933c9c30", af_sarah: "4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a",
  af_sky: "4435255c9744f3f31659e0d714ab7689bf65d9e77ec1cce060f083912614f0b9", am_adam: "162b035ed91cfc48b6046982184c645f72edcdd1b82843347f605d7bf7b15716",
  am_echo: "3968b92c3c4cd1c4416dbded36c13eaa388a90d5788d02a13e4d781f5f8cf3c3", am_eric: "e8b5be17edd1e3636901ce7598baafe2dc8dd8ff707a0c23bf9e461add7e2832",
  am_fenrir: "c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43", am_liam: "52403be32fd047c6a44517cb0bcd6b134f2a18baa73e70ef41651e0eab921ade",
  am_michael: "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1", am_onyx: "da5d135b424164916d75a68ffb4c2abce3d7d5ccc82dd1ee6cf447ce286145e6",
  am_puck: "fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0", am_santa: "61150cf726ab6c5ed7a99f90a304f91f5a72c00c592e89ec94e5df11c319227a",
  bf_alice: "08afa6ba24da61ea5e8efa139e5aadc938d83f0a6da5a900adaf763ac1da5573", bf_emma: "669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73",
  bf_isabella: "3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f", bf_lily: "5e0ee32ebe64a467124976b14e69590746f1c4ce41a12b587a50c862edfea335",
  bm_daniel: "6b3194bbceffb746733cbc22c8f593dd44e401a71d53895a2dca891bc595a1e8", bm_fable: "f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1",
  bm_george: "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc", bm_lewis: "b8f671cef828c30e66fdf0b0756a76bba58f6bb3398cbbf27058642acbcedb97",
};
const PY_PACKAGES = ["kokoro-onnx==0.6.1", "soundfile==0.13.1"];

const say = (s: string) => console.log(s);
const ok = (s: string) => console.log(`  ✓ ${s}`);
const warn = (s: string) => console.log(`  ! ${s}`);

function sha256(file: string): Promise<string> {
  return new Promise((res, rej) => {
    const h = createHash("sha256");
    createReadStream(file).on("data", d => h.update(d)).on("end", () => res(h.digest("hex"))).on("error", rej);
  });
}

/** Download with resume and sha256 check; a finished, verified file is never fetched again. */
export async function download(url: string, dest: string, sha?: string, label = dest): Promise<void> {
  if (existsSync(dest) && (!sha || await sha256(dest) === sha)) return;
  mkdirSync(join(dest, ".."), { recursive: true });
  const part = dest + ".part";
  for (let attempt = 1; ; attempt++) {
    try {
      const have = existsSync(part) ? statSync(part).size : 0;
      const r = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {}, redirect: "follow" });
      if (r.status === 416) { /* already complete */ }
      else if (r.status === 404 || r.status === 403 || r.status === 401) throw Object.assign(new Error(`HTTP ${r.status}`), { final: true });
      else if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      else {
        const append = r.status === 206;
        const total = Number(r.headers.get("content-length") ?? 0) + (append ? have : 0);
        let got = append ? have : 0, shown = -1;
        const body = Readable.fromWeb(r.body as any);
        body.on("data", (c: Buffer) => {
          got += c.length;
          const pct = total ? Math.floor((got / total) * 20) : -1;
          if (pct !== shown && total > 5e6) { shown = pct; process.stdout.write(`\r    ${label}: ${(got / 1048576).toFixed(0)}/${(total / 1048576).toFixed(0)} MB `); }
        });
        await pipeline(body, createWriteStream(part, { flags: append ? "a" : "w" }));
        if (total > 5e6) process.stdout.write("\n");
      }
      if (sha && await sha256(part) !== sha) { rmSync(part, { force: true }); throw new Error("checksum mismatch (file deleted, retrying)"); }
      renameSync(part, dest);
      return;
    } catch (e: any) {
      if (e.final || attempt >= 4) throw new Error(`could not download ${label}: ${e.message}`);
      warn(`${label}: ${e.message}; retrying (${attempt}/3)…`);
      await new Promise(r => setTimeout(r, 3000 * attempt));
    }
  }
}

/** kokoro-onnx supports Python 3.10 - 3.13 (a newer system Python must not be picked). Returns [command, leading args]. */
function findPython(): [string, string[]] | null {
  const cands: [string, string[]][] = IS_WIN
    ? [..."13 12 11 10".split(" ").map(v => ["py", [`-3.${v}`]] as [string, string[]]), ["python", []], ["python3", []]]
    : [..."13 12 11 10".split(" ").map(v => [`python3.${v}`, []] as [string, string[]]), ["python3", []], ["python", []]];
  for (const [c, pre] of cands) {
    const r = spawnSync(c, [...pre, "-c", "import sys; print(sys.version_info[0]*100+sys.version_info[1])"], { encoding: "utf8" });
    const v = Number(r.stdout?.trim());
    if (r.status === 0 && v >= 310 && v <= 313) return [c, pre];
  }
  return null;
}

function sh(cmd: string, args: string[], opts: { cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: opts.cwd, shell: IS_WIN && /\.(cmd|bat)$|^npm$|^flutter$/.test(cmd) });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status})`);
}

async function setupKokoro(small: boolean) {
  say("▶ voice: Kokoro-82M (Apache-2.0, free for commercial use)");
  const own = bundled("python");   // the installed app ships its own Python with kokoro-onnx already installed
  if (own) {
    if (spawnSync(own, ["-I", "-c", "import kokoro_onnx, soundfile"], { encoding: "utf8", env: toolEnv() }).status !== 0) throw new Error("the bundled Python is missing its voice packages; reinstall the app.");
  } else {
    if (!existsSync(venvBin("python"))) {
      const py = findPython();
      if (!py) throw new Error(`Python 3.10-3.13 is needed for the local voice (a newer Python isn't supported yet). Install it (${IS_WIN ? "winget install Python.Python.3.12" : process.platform === "darwin" ? "brew install python@3.12" : "sudo apt install python3 python3-venv"}) and run setup again, or use --voice none.`);
      say(`  creating the voice environment in ${venvDir()}`);
      sh(py[0], [...py[1], "-m", "venv", venvDir()]);
    }
    const have = spawnSync(venvBin("python"), ["-c", "import kokoro_onnx, soundfile"], { encoding: "utf8" }).status === 0;
    if (!have) { say("  installing Python packages (kokoro-onnx, soundfile)…"); sh(venvBin("python"), ["-m", "pip", "install", "-q", "--disable-pip-version-check", ...PY_PACKAGES]); }

  }
  ok("Python packages");

  const dir = join(voicesDir(), "kokoro");
  const m = KOKORO_MODELS[small ? "small" : "full"];
  say(`  model: ${m.as} (${m.mb} MB, resumes if interrupted)`);
  await download(`${KOKORO_BASE}/${m.src}`, join(dir, m.as), m.sha, m.as);
  ok("model verified");

  const pack = join(dir, "voices-v1.0.bin");
  if (!existsSync(pack)) {
    say(`  voices: ${Object.keys(KOKORO_VOICES).length} English voices`);
    for (const [v, sha] of Object.entries(KOKORO_VOICES)) await download(`${KOKORO_BASE}/voices/${v}.bin`, join(dir, "raw", `${v}.bin`), sha, v);
    // Pack them the way kokoro-onnx loads voices: one .npz, each voice shaped (510, 1, 256).
    const r = spawnSync(kokoroFiles()?.python ?? own ?? venvBin("python"), ["-I", "-c", [
      "import numpy as np, os, sys",
      "d = sys.argv[1]; out = sys.argv[2]",
      "v = {f[:-4]: np.fromfile(os.path.join(d, f), dtype=np.float32).reshape(-1, 1, 256) for f in sorted(os.listdir(d)) if f.endswith('.bin')}",
      "f = open(out + '.tmp', 'wb'); np.savez(f, **v); f.close(); os.replace(out + '.tmp', out)",
      "print(len(v))",
    ].join("\n"), join(dir, "raw"), pack], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`could not pack the voices: ${r.stderr.slice(-400)}`);
    rmSync(join(dir, "raw"), { recursive: true, force: true });
  }
  rmSync(join(dir, "voices.json"), { force: true });   // the voice list cache is rebuilt from the pack
  ok("voices ready");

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
