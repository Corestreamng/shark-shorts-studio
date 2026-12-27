/**
 * Assemble a self-contained desktop app bundle (Flutter app + Node engine + Node, Python/Kokoro-deps, ffmpeg/ffprobe).
 * Voices and the renderer browser download on first use inside the user's data folder.
 *
 *   node scripts/bundle.ts --out dist/linux-x64 [--target linux-x64] [--app-build ...] [--cache ...]
 */
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { download } from "../src/lib/download.ts";
import { ROOT } from "../src/lib/util.ts";
import { IS_WIN } from "../src/lib/paths.ts";

const NODE_VER = "24.14.1";
const PY_TAG = "20261208";
// ffmpeg for Linux and Windows comes from this repo's pinned "build-deps" release (see .github/workflows/mirror-build-deps.yml).
const PY_VER = "3.12.16";

interface TargetSpec {
  nodeFile: string;
  nodeSha: string;
  pyFile: string;
  pySha: string;
  ffmpeg: { url: string; sha?: string }[];
  defaultAppBuild: string;
}

const TARGETS: Record<string, TargetSpec> = {
  "linux-x64": {
    nodeFile: `node-v${NODE_VER}-linux-x64.tar.xz`,
    nodeSha: "84d38715d449447117d05c3e71acd78daa49d5b1bfa8aacf610303920c3322be",
    pyFile: `cpython-${PY_VER}+${PY_TAG}-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz`,
    pySha: "540c6895268822c90e4e285ce22badfce6846c3b36cf8aef62be97cd081a6b0b",
    ffmpeg: [{ url: "https://github.com/Corestreamng/shark-shorts-studio/releases/download/build-deps/ffmpeg-2026-12-13-linux64-gpl.tar.xz", sha: "14aaf1af7309e7bd7bef6147c626941d981077507f9e3b2fc92a79ba83ffe8d2" }],
    defaultAppBuild: "app/build/linux/x64/release/bundle",
  },
  "linux-arm64": {
    nodeFile: `node-v${NODE_VER}-linux-arm64.tar.xz`,
    nodeSha: "71e427e28b78846f201d4d5ecc30cb13d1508ca099ef3871889a1256c7d6f67e",
    pyFile: `cpython-${PY_VER}+${PY_TAG}-aarch64-unknown-linux-gnu-install_only_stripped.tar.gz`,
    pySha: "ea457787dd6b1e2eb9eb942b7a81a61a2e55c69b61cc0e7f66a36402235ba720",
    ffmpeg: [{ url: "https://github.com/Corestreamng/shark-shorts-studio/releases/download/build-deps/ffmpeg-2026-12-13-linuxarm64-gpl.tar.xz", sha: "aee77d2ebb397f2f0d6ef482cb7c282170140c29e64f71467292c2ede326b1ae" }],
    defaultAppBuild: "app/build/linux/arm64/release/bundle",
  },
  "darwin-arm64": {
    nodeFile: `node-v${NODE_VER}-darwin-arm64.tar.gz`,
    nodeSha: "25495ff85bd89e2d8a24d88566d7e2f827c6b0d3d872b2cebf75371f93fcb1fe",
    pyFile: `cpython-${PY_VER}+${PY_TAG}-aarch64-apple-darwin-install_only_stripped.tar.gz`,
    pySha: "141b69743c3d14686cce46e5264152f8f906ae31d41b2d8e2987542606ce24c9",
    ffmpeg: [
      { url: "https://ffmpeg.martin-riedl.de/download/macos/arm64/1796396154_N-129481-gfd77d02270/ffmpeg.zip", sha: "e8d059f4af59554ff390a8d3038841bb78cf1f5bd66b83e0cf899f55999e3b65" },
      { url: "https://ffmpeg.martin-riedl.de/download/macos/arm64/1796396154_N-129481-gfd77d02270/ffprobe.zip", sha: "dba5aa27f2004f5f1f0ce3c715dd23ea6ae7ae52c9f981ff60702bec7a662d1d" },
    ],
    defaultAppBuild: "app/build/macos/Build/Products/Release/Shark Shorts Studio.app",
  },
  "darwin-x64": {
    nodeFile: `node-v${NODE_VER}-darwin-x64.tar.gz`,
    nodeSha: "2526230ad7d922be82d4fdb1e7ee1e84303e133e3b4b0ec4c2897ab31de0253d",
    pyFile: `cpython-${PY_VER}+${PY_TAG}-x86_64-apple-darwin-install_only_stripped.tar.gz`,
    pySha: "238b575ca849fbe0e74be01a52a52ea3585b807712063bea10a3190b77d90bc2",
    ffmpeg: [
      { url: "https://ffmpeg.martin-riedl.de/download/macos/amd64/1767299902_N-122320-g38e89fe502/ffmpeg.zip", sha: "6f0736d424b7426f8cbb7bba5c5448d94c976c138c669593b1f40ba534ed192f" },
      { url: "https://ffmpeg.martin-riedl.de/download/macos/amd64/1767299902_N-122320-g38e89fe502/ffprobe.zip", sha: "46852ce00ae6f722ed30be269f310ea96c106a4246f2905d3147c5e02293081c" },
    ],
    defaultAppBuild: "app/build/macos/Build/Products/Release/Shark Shorts Studio.app",
  },
  "win32-x64": {
    nodeFile: `node-v${NODE_VER}-win-x64.zip`,
    nodeSha: "6e50ce5498c0cebc20fd39ab3ff5df836ed2f8a31aa093cecad8497cff126d70",
    pyFile: `cpython-${PY_VER}+${PY_TAG}-x86_64-pc-windows-msvc-install_only_stripped.tar.gz`,
    pySha: "82436afd216d3c0b6475bca0a89303805e1f06078403daee00704f702759c7d8",
    ffmpeg: [{ url: "https://github.com/Corestreamng/shark-shorts-studio/releases/download/build-deps/ffmpeg-2026-12-13-win64-gpl.zip", sha: "d990a47dffc4e4ecbb091e5ab0f52e3e67c222b8132c34dccfc2467130714836" }],
    defaultAppBuild: "app/build/windows/x64/runner/Release",
  },
};

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}

function sh(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env: opts.env ?? process.env, cwd: opts.cwd });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status})`);
}

function unpack(archive: string, dest: string) {
  mkdirSync(dest, { recursive: true });
  if (IS_WIN) {
    const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
    sh(tar, ["-xf", archive, "-C", dest]);
    return;
  }
  if (archive.endsWith(".zip")) {
    sh("unzip", ["-oq", archive, "-d", dest]);
  } else if (archive.endsWith(".tar.xz")) {
    sh("tar", ["-xJf", archive, "-C", dest]);
  } else {
    sh("tar", ["-xzf", archive, "-C", dest]);
  }
}

function findFiles(dir: string, names: Set<string>, out: Record<string, string> = {}): Record<string, string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) findFiles(p, names, out);
    else if (names.has(e.name) && !out[e.name]) out[e.name] = p;
  }
  return out;
}

async function main() {
  const target = arg("--target", `${process.platform}-${process.arch}`)!;
  const spec = TARGETS[target];
  if (!spec) throw new Error(`Unsupported target "${target}". Known: ${Object.keys(TARGETS).join(", ")}`);
  const outArg = arg("--out");
  if (!outArg) throw new Error("usage: node scripts/bundle.ts --out <stagingDir> [--target ...] [--app-build ...]");
  const outDir = resolve(outArg);
  const cacheDir = resolve(arg("--cache", join(ROOT, ".cache", "bundle"))!);
  const appBuild = resolve(ROOT, arg("--app-build", spec.defaultAppBuild)!);
  if (!existsSync(appBuild)) throw new Error(`Flutter app build not found at ${appBuild}`);

  const win = target.startsWith("win32");
  const mac = target.startsWith("darwin");

  console.log(`▶ bundling Shark Shorts Studio (${target}) → ${outDir}`);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  mkdirSync(cacheDir, { recursive: true });

  // 1. Copy the Flutter desktop app
  let engineDir: string;
  if (mac) {
    const appOut = join(outDir, "Shark Shorts Studio.app");
    cpSync(appBuild, appOut, { recursive: true });
    engineDir = join(appOut, "Contents", "Resources", "engine");
  } else {
    cpSync(appBuild, outDir, { recursive: true });
    engineDir = join(outDir, "engine");
  }
  mkdirSync(engineDir, { recursive: true });

  // 2. Copy the engine source, assets, formats, styles, config, and node_modules
  console.log("  copying engine files and node_modules…");
  for (const d of ["src", "formats", "styles", "branding", "assets"]) {
    if (existsSync(join(ROOT, d))) cpSync(join(ROOT, d), join(engineDir, d), { recursive: true });
    else mkdirSync(join(engineDir, d), { recursive: true });
  }
  for (const f of ["package.json", "package-lock.json"]) copyFileSync(join(ROOT, f), join(engineDir, f));
  mkdirSync(join(engineDir, "config"), { recursive: true });
  copyFileSync(join(ROOT, "config", "studio.json"), join(engineDir, "config", "studio.json"));
  copyFileSync(join(ROOT, "THIRD_PARTY_NOTICES.md"), join(engineDir, "THIRD_PARTY_NOTICES.md"));   // licences + GPL source offer (FFmpeg, espeak-ng)
  if (!existsSync(join(ROOT, "node_modules", "hyperframes"))) throw new Error("node_modules/hyperframes missing; run npm ci first");
  cpSync(join(ROOT, "node_modules"), join(engineDir, "node_modules"), { recursive: true, dereference: true });
  const webBuild = join(ROOT, "app", "build", "web");
  if (existsSync(join(webBuild, "index.html"))) {
    cpSync(webBuild, join(engineDir, "web"), { recursive: true });
  }

  // CLI wrapper sharing the exact same workspace and bundled runtime as the desktop GUI
  if (win) {
    // Lives in its own bin\ folder: only that folder goes on the system PATH, so none of the app's DLLs are exposed to other programs.
    mkdirSync(join(outDir, "bin"), { recursive: true });
    writeFileSync(join(outDir, "bin", "shark-shorts-studio-cli.cmd"), [
      "@echo off",
      "setlocal",
      "set \"HERE=%~dp0..\\\"",
      "if \"%SHARK_SHORTS_STUDIO_HOME%\"==\"\" set \"SHARK_SHORTS_STUDIO_HOME=%LOCALAPPDATA%\\shark-shorts-studio\\workspace\"",
      "set \"SHARK_SHORTS_STUDIO_RUNTIME=%HERE%engine\\runtime\"",
      "\"%HERE%engine\\runtime\\node\\node.exe\" \"%HERE%engine\\src\\cli.ts\" %*",
      "",
    ].join("\r\n"));
  } else if (mac) {
    const cliPath = join(outDir, "Shark Shorts Studio.app", "Contents", "MacOS", "shark-shorts-studio-cli");
    writeFileSync(cliPath, [
      "#!/bin/sh",
      "HERE=\"$(cd \"$(dirname \"$0\")\" && pwd)\"",
      "ENGINE=\"$(cd \"$HERE/../Resources/engine\" && pwd)\"",
      "export SHARK_SHORTS_STUDIO_HOME=\"${SHARK_SHORTS_STUDIO_HOME:-$HOME/Library/Application Support/shark-shorts-studio/workspace}\"",
      "export SHARK_SHORTS_STUDIO_RUNTIME=\"$ENGINE/runtime\"",
      "exec \"$ENGINE/runtime/node/bin/node\" \"$ENGINE/src/cli.ts\" \"$@\"",
      "",
    ].join("\n"));
    chmodSync(cliPath, 0o755);
  } else {
    const cliPath = join(outDir, "shark-shorts-studio-cli");
    writeFileSync(cliPath, [
      "#!/bin/sh",
      "HERE=\"$(cd \"$(dirname \"$(readlink -f \"$0\")\")\" && pwd)\"",
      "ENGINE=\"$HERE/engine\"",
      "export SHARK_SHORTS_STUDIO_HOME=\"${SHARK_SHORTS_STUDIO_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/shark-shorts-studio/workspace}\"",
      "export SHARK_SHORTS_STUDIO_RUNTIME=\"$ENGINE/runtime\"",
      "exec \"$ENGINE/runtime/node/bin/node\" \"$ENGINE/src/cli.ts\" \"$@\"",
      "",
    ].join("\n"));
    chmodSync(cliPath, 0o755);
  }

  const rtDir = join(engineDir, "runtime");
  const tmpWork = join(tmpdir(), `sss-bundle-${Date.now()}`);
  mkdirSync(tmpWork, { recursive: true });

  try {
    // 3. Bundle Node.js
    const nodeArc = join(cacheDir, spec.nodeFile);
    await download(`https://nodejs.org/dist/v${NODE_VER}/${spec.nodeFile}`, nodeArc, spec.nodeSha ? { sha256: spec.nodeSha } : {}, spec.nodeFile);
    const nodeTmp = join(tmpWork, "node");
    unpack(nodeArc, nodeTmp);
    const nodeBinName = win ? "node.exe" : "node";
    const foundNode = findFiles(nodeTmp, new Set([nodeBinName]));
    if (!foundNode[nodeBinName]) throw new Error(`could not find ${nodeBinName} inside ${spec.nodeFile}`);
    const nodeDest = win ? join(rtDir, "node", "node.exe") : join(rtDir, "node", "bin", "node");
    mkdirSync(join(nodeDest, ".."), { recursive: true });
    copyFileSync(foundNode[nodeBinName], nodeDest);
    if (!win) chmodSync(nodeDest, 0o755);
    console.log(`  ✓ Node ${NODE_VER}`);

    // 4. Bundle FFmpeg + FFprobe
    const binDir = join(rtDir, "bin");
    mkdirSync(binDir, { recursive: true });
    const ffNames = new Set([win ? "ffmpeg.exe" : "ffmpeg", win ? "ffprobe.exe" : "ffprobe"]);
    const ffTmp = join(tmpWork, "ffmpeg");
    for (const [idx, f] of spec.ffmpeg.entries()) {
      const name = `${target}-ff-${idx}-${f.url.split("/").pop()!}`;
      const arc = join(cacheDir, name);
      await download(f.url, arc, f.sha ? { sha256: f.sha } : {}, name);
      unpack(arc, join(ffTmp, String(idx)));
    }
    const foundFf = findFiles(ffTmp, ffNames);
    for (const bin of ffNames) {
      if (!foundFf[bin]) throw new Error(`missing ${bin} in downloaded FFmpeg archive`);
      const dest = join(binDir, bin);
      copyFileSync(foundFf[bin], dest);
      if (!win) chmodSync(dest, 0o755);
    }
    console.log("  ✓ FFmpeg + FFprobe");

    // 5. Bundle relocatable Python + Kokoro dependencies
    const pyArc = join(cacheDir, spec.pyFile);
    const pyUrl = `https://github.com/astral-sh/python-build-standalone/releases/download/${PY_TAG}/${encodeURIComponent(spec.pyFile)}`;
    await download(pyUrl, pyArc, { sha256: spec.pySha }, spec.pyFile);
    unpack(pyArc, rtDir);   // extracts into rtDir/python/
    const pyBin = win ? join(rtDir, "python", "python.exe") : join(rtDir, "python", "bin", "python3");
    if (!existsSync(pyBin)) throw new Error(`bundled Python missing at ${pyBin}`);
    const cleanPyEnv: NodeJS.ProcessEnv = { ...process.env, PYTHONNOUSERSITE: "1", PYTHONDONTWRITEBYTECODE: "1" };
    for (const k of ["PYTHONPATH", "PYTHONHOME", "PYTHONSTARTUP", "PYTHONUSERBASE"]) delete cleanPyEnv[k];
    console.log("  installing kokoro-onnx + numpy + soundfile into bundled Python…");
    sh(pyBin, ["-I", "-m", "pip", "install", "-q", "--no-cache-dir", "--disable-pip-version-check", "kokoro-onnx==0.6.1", "numpy", "soundfile==0.13.1"], { env: cleanPyEnv });
    sh(pyBin, ["-I", "-c", "import kokoro_onnx, soundfile; print('python deps ok')"], { env: cleanPyEnv });
    console.log(`  ✓ Python ${PY_VER} + kokoro-onnx`);

    // 6. Smoke-check the bundled engine
    const smokeHome = join(tmpWork, "home");
    mkdirSync(smokeHome, { recursive: true });
    sh(nodeDest, [join(engineDir, "src", "cli.ts"), "doctor"], {
      cwd: engineDir,
      env: { ...process.env, SHARK_SHORTS_STUDIO_HOME: smokeHome, SHARK_SHORTS_STUDIO_RUNTIME: rtDir, HYPERFRAMES_NO_TELEMETRY: "1" },
    });
    console.log(`\n✓ Bundle ready: ${outDir}`);
  } finally {
    rmSync(tmpWork, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
