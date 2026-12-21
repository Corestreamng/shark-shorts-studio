/**
 * Everything the app can download or manage, in one place: voice engines and voices, the renderer browser,
 * the bundled tools, the data folder. The CLI (`resources`), the server (/api/resources) and the app's
 * "Resources & models" screen all use this module, so they always agree.
 *
 * Rules: every download is verified (sha256 / md5 / exact size), nothing is fetched twice, nothing is
 * installed outside the data folder, and each item shows its licence and whether it is OK for monetized videos.
 */
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { download } from "./lib/download.ts";
import { IS_MAC, IS_WIN, dataDir, hyperframesCmd, kokoroFiles, piperManagedBin, piperVoiceDirs, venvBin, venvDir, voicesDir, chromePath, setConfiguredDataDir } from "./lib/paths.ts";
import { bundled, toolEnv } from "./lib/runtime.ts";
import { ROOT, hasBin } from "./lib/util.ts";
import { listArtStyles, resolveStyleId } from "./styles.ts";
import { PREVIEW, PREVIEW_VERSION, checkPreview, createPreviewRenderContext, renderStylePreview, styleContentHash } from "./engine/stylepreview.ts";

export type Log = (line: string) => void;
const say: Log = s => console.log(s);

// ───────────────────────── Kokoro (voice engine, Apache-2.0) ─────────────────────────

/** Kokoro-82M v1.0 (Apache-2.0), ONNX export pinned to one Hugging Face commit. */
const KOKORO_REV = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";
export const KOKORO_BASE = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/${KOKORO_REV}`;
export const KOKORO_MODELS = {
  full: { src: "onnx/model.onnx", as: "kokoro-v1.0.onnx", sha: "8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb", mb: 326, label: "Full quality" },
  small: { src: "onnx/model_fp16.onnx", as: "kokoro-v1.0.fp16.onnx", sha: "ba4527a874b42b21e35f468c10d326fdff3c7fc8cac1f85e9eb6c0dfc35c334a", mb: 163, label: "Smaller (half-size)" },
} as const;
export type KokoroVariant = keyof typeof KOKORO_MODELS;

export interface VoicePack { id: string; label: string; lang: string; base: boolean; voices: Record<string, string> }
const V = (o: Record<string, string>) => o;
export const KOKORO_PACKS: VoicePack[] = [
  { id: "en-US", label: "English (US)", lang: "en-us", base: true, voices: V({
    af_alloy: "c4a6b876047fd7fb472edf4ebd63cfac7c3b958a7cae7c106e8f038ca6308c45", af_aoede: "4a004c33430762e2461eedb2013fad808ef4ab3121f5300f554476caf58d8361",
    af_bella: "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b", af_heart: "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b",
    af_jessica: "a240a5e3c15b43563d6e923bdca8ef5613a23471d9b77653694012435df23bd8", af_kore: "9be5221b6a941c04b561959b8ff0b06e809444dcc4ab7e75a7b23606f691819e",
    af_nicole: "cd2191ab31b914ed7b318416b0e4440fdf392ddad9106a060819aa600a64f59a", af_nova: "18778272caa0d0eebaea251c35fd635f038434f9eee5e691d02a174bd328414f",
    af_river: "00a2bcf82b1d86e8f19902ede58c65ccf6c0e43b44b7d74fad54e5d8933c9c30", af_sarah: "4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a",
    af_sky: "4435255c9744f3f31659e0d714ab7689bf65d9e77ec1cce060f083912614f0b9", am_adam: "162b035ed91cfc48b6046982184c645f72edcdd1b82843347f605d7bf7b15716",
    am_echo: "3968b92c3c4cd1c4416dbded36c13eaa388a90d5788d02a13e4d781f5f8cf3c3", am_eric: "e8b5be17edd1e3636901ce7598baafe2dc8dd8ff707a0c23bf9e461add7e2832",
    am_fenrir: "c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43", am_liam: "52403be32fd047c6a44517cb0bcd6b134f2a18baa73e70ef41651e0eab921ade",
    am_michael: "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1", am_onyx: "da5d135b424164916d75a68ffb4c2abce3d7d5ccc82dd1ee6cf447ce286145e6",
    am_puck: "fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0", am_santa: "61150cf726ab6c5ed7a99f90a304f91f5a72c00c592e89ec94e5df11c319227a" }) },
  { id: "en-GB", label: "English (UK)", lang: "en-gb", base: true, voices: V({
    bf_alice: "08afa6ba24da61ea5e8efa139e5aadc938d83f0a6da5a900adaf763ac1da5573", bf_emma: "669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73",
    bf_isabella: "3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f", bf_lily: "5e0ee32ebe64a467124976b14e69590746f1c4ce41a12b587a50c862edfea335",
    bm_daniel: "6b3194bbceffb746733cbc22c8f593dd44e401a71d53895a2dca891bc595a1e8", bm_fable: "f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1",
    bm_george: "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc", bm_lewis: "b8f671cef828c30e66fdf0b0756a76bba58f6bb3398cbbf27058642acbcedb97" }) },
  { id: "es", label: "Spanish", lang: "es", base: false, voices: V({ ef_dora: "f66ec66bd295acb18372e37008533a9a3228483ccd294e7538d5d9294ac9a532", em_alex: "27809e9eafdcbcfff90a3016c697568676531de2a2c39cee29c96c7bd6b83e95", em_santa: "ad43b774e1ca24d05c6161297d8aeb770ac3d29bb95daf516727af5f7d543683" }) },
  { id: "fr", label: "French", lang: "fr-fr", base: false, voices: V({ ff_siwis: "a35f5675ad08948e326ae75fd0ea16ba5d0042e4f76b5f3d1df77d0a48c54861" }) },
  { id: "hi", label: "Hindi", lang: "hi", base: false, voices: V({ hf_alpha: "040be6a4425411cc01fda5fd06693c76bfa78572632852bc8cda9c99232ffb56", hf_beta: "cd83ae0bb9b2e4e4fb92b4973bd8d1822ca0036d3c498bf4fc89aa8e33917cc7", hm_omega: "b02d9222d9ed00ce26b302173a862c2c93f96cc40b5c422b8d14910b9ff34137", hm_psi: "644daf88ba8aeb7bd08950bbdcd4453bb280864e49dc4df93fabc6be32e03f37" }) },
  { id: "it", label: "Italian", lang: "it", base: false, voices: V({ if_sara: "409b69248798fcdc2542330c76953d230710f19b057e59cb82fdc3c4cf71265c", im_nicola: "bc578e510d52a96d6940d46f12e96d7b3df00905dbea075113226d100e6e1ab0" }) },
  { id: "pt-BR", label: "Portuguese (Brazil)", lang: "pt-br", base: false, voices: V({ pf_dora: "3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee", pm_alex: "0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a", pm_santa: "8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede" }) },
];

/** The language a Kokoro voice speaks, from its id prefix (af_heart → en-us). Falls back to the configured language. */
export function kokoroLangOf(voice: string, fallback = "en-us"): string {
  const prefix = voice.split(/[:,]/)[0].trim().slice(0, 2);
  const pack = KOKORO_PACKS.find(p => Object.keys(p.voices).some(v => v.startsWith(prefix + "_")));
  return pack?.lang ?? fallback;
}

const kokoroDir = () => join(voicesDir(), "kokoro");
const rawDir = () => join(kokoroDir(), "raw");

function findPython(): [string, string[]] | null {
  const cands: [string, string[]][] = IS_WIN
    ? [..."13 12 11 10".split(" ").map(v => ["py", [`-3.${v}`]] as [string, string[]]), ["python", []], ["python3", []]]
    : [..."13 12 11 10".split(" ").map(v => [`python3.${v}`, []] as [string, string[]]), ["python3", []], ["python", []]];
  for (const [c, pre] of cands) {
    const r = spawnSync(c, [...pre, "-c", "import sys; print(sys.version_info[0]*100+sys.version_info[1])"], { encoding: "utf8" });
    const v = Number(r.stdout?.trim());
    if (r.status === 0 && v >= 310 && v <= 313) return [c, pre];   // kokoro-onnx supports Python 3.10 - 3.13
  }
  return null;
}
const sh = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", env: toolEnv(), shell: IS_WIN && /\.(cmd|bat)$/.test(cmd) });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status})`);
};
const PY_PACKAGES = ["kokoro-onnx==0.6.1", "soundfile==0.13.1"];

/** The Python that runs Kokoro: the app's bundled one, or a managed venv created on demand from a system Python. */
export function ensureKokoroPython(log: Log = say): string {
  const own = bundled("python");
  if (own) {
    if (spawnSync(own, ["-I", "-c", "import kokoro_onnx, soundfile"], { encoding: "utf8", env: toolEnv() }).status !== 0) throw new Error("the bundled Python is missing its voice packages; reinstall the app.");
    return own;
  }
  if (!existsSync(venvBin("python"))) {
    const py = findPython();
    if (!py) throw new Error(`Python 3.10-3.13 is needed for the local voice (a newer Python isn't supported yet). Install it (${IS_WIN ? "winget install Python.Python.3.12" : IS_MAC ? "brew install python@3.12" : "sudo apt install python3 python3-venv"}) and try again.`);
    log(`  creating the voice environment in ${venvDir()}`);
    sh(py[0], [...py[1], "-m", "venv", venvDir()]);
  }
  if (spawnSync(venvBin("python"), ["-c", "import kokoro_onnx, soundfile"], { encoding: "utf8" }).status !== 0) {
    log("  installing Python packages (kokoro-onnx, soundfile)…");
    sh(venvBin("python"), ["-m", "pip", "install", "-q", "--disable-pip-version-check", ...PY_PACKAGES]);
  }
  return venvBin("python");
}

interface KokoroManifest { voices: string[] }
const manifestFile = () => join(kokoroDir(), "installed.json");
function kokoroManifest(): KokoroManifest {
  try { return JSON.parse(readFileSync(manifestFile(), "utf8")); } catch { /* none yet */ }
  // Installs from before the manifest existed had the 28 English voices packed together.
  return { voices: existsSync(join(kokoroDir(), "voices-v1.0.bin")) ? KOKORO_PACKS.filter(p => p.base).flatMap(p => Object.keys(p.voices)) : [] };
}
const saveManifest = (m: KokoroManifest) => { mkdirSync(kokoroDir(), { recursive: true }); writeFileSync(manifestFile(), JSON.stringify(m, null, 2)); };

export const installedKokoroModels = (): KokoroVariant[] => (Object.keys(KOKORO_MODELS) as KokoroVariant[]).filter(v => existsSync(join(kokoroDir(), KOKORO_MODELS[v].as)));
export const installedKokoroVoices = (): string[] => kokoroManifest().voices;

export async function installKokoroModel(variant: KokoroVariant, log: Log = say) {
  const m = KOKORO_MODELS[variant];
  if (!m) throw new Error(`unknown voice model "${variant}" (full | small)`);
  log(`  model: ${m.as} (${m.mb} MB, resumes if interrupted)`);
  await download(`${KOKORO_BASE}/${m.src}`, join(kokoroDir(), m.as), { sha256: m.sha }, m.as, log);
  log("  ✓ model verified");
}

/** Pack every voice file in raw/ into the single file kokoro-onnx loads (each voice shaped 510×1×256). */
function packVoices(python: string, voices: string[]) {
  const out = join(kokoroDir(), "voices-v1.0.bin");
  if (!voices.length) { rmSync(out, { force: true }); return; }
  const r = spawnSync(python, ["-I", "-c", [
    "import numpy as np, os, sys",
    "d, out = sys.argv[1], sys.argv[2]; names = sys.argv[3:]",
    "v = {n: np.fromfile(os.path.join(d, n + '.bin'), dtype=np.float32).reshape(-1, 1, 256) for n in sorted(names)}",
    "f = open(out + '.tmp', 'wb'); np.savez(f, **v); f.close(); os.replace(out + '.tmp', out)",
  ].join("\n"), rawDir(), out, ...voices], { encoding: "utf8", env: toolEnv() });
  if (r.status !== 0) throw new Error(`could not pack the voices: ${r.stderr.slice(-400)}`);
}

/** Install voice packs (language groups). The English packs are always kept: they are the default narrators. */
export async function installKokoroPacks(ids: string[], log: Log = say) {
  const python = ensureKokoroPython(log);
  const want = new Set([...KOKORO_PACKS.filter(p => p.base).map(p => p.id), ...ids]);
  const packs = KOKORO_PACKS.filter(p => want.has(p.id));
  const unknown = ids.filter(i => !KOKORO_PACKS.some(p => p.id === i));
  if (unknown.length) throw new Error(`unknown voice pack(s): ${unknown.join(", ")}`);
  const have = new Set(kokoroManifest().voices);
  for (const p of packs) {
    const missing = Object.entries(p.voices).filter(([v]) => !existsSync(join(rawDir(), `${v}.bin`)));
    if (missing.length) log(`  voices: ${p.label} (${Object.keys(p.voices).length})`);
    for (const [v, sha] of missing) await download(`${KOKORO_BASE}/voices/${v}.bin`, join(rawDir(), `${v}.bin`), { sha256: sha }, v, log);
    for (const v of Object.keys(p.voices)) have.add(v);
  }
  const voices = [...have].filter(v => existsSync(join(rawDir(), `${v}.bin`))).sort();
  packVoices(python, voices);
  saveManifest({ voices });
  rmSync(join(kokoroDir(), "voices.json"), { force: true });   // the voice-list cache is rebuilt from the pack
  log("  ✓ voices ready");
}

export async function removeKokoroPack(id: string) {
  const p = KOKORO_PACKS.find(x => x.id === id);
  if (!p) throw new Error(`unknown voice pack "${id}"`);
  if (p.base) throw new Error(`${p.label} voices are the default narrators and can't be removed (remove the whole voice model instead).`);
  for (const v of Object.keys(p.voices)) rmSync(join(rawDir(), `${v}.bin`), { force: true });
  const left = kokoroManifest().voices.filter(v => !(v in p.voices));
  packVoices(ensureKokoroPython(), left);
  saveManifest({ voices: left });
  rmSync(join(kokoroDir(), "voices.json"), { force: true });
}

export async function removeKokoroModel(variant: KokoroVariant) {
  const m = KOKORO_MODELS[variant];
  if (!m) throw new Error(`unknown voice model "${variant}"`);
  rmSync(join(kokoroDir(), m.as), { force: true });
}

/** Everything the free local voice needs: Python, model, the English voices, plus a spoken proof. */
export async function installKokoro(opts: { variant?: KokoroVariant; packs?: string[] } = {}, log: Log = say) {
  ensureKokoroPython(log);
  await installKokoroModel(opts.variant ?? "full", log);
  await installKokoroPacks(opts.packs ?? [], log);
}

// ───────────────────────── Piper (optional second voice engine) ─────────────────────────

/** Piper's last upstream release (MIT code; it bundles espeak-ng, GPL-3.0). Sizes are pinned; upstream publishes no checksums. */
const PIPER_TAG = "2023.11.14-2";
const PIPER_ASSETS: Record<string, { file: string; size: number }> = {
  "linux-x64": { file: "piper_linux_x86_64.tar.gz", size: 26460462 },
  "linux-arm64": { file: "piper_linux_aarch64.tar.gz", size: 26004717 },
  "darwin-x64": { file: "piper_macos_x64.tar.gz", size: 19146927 },
  "darwin-arm64": { file: "piper_macos_aarch64.tar.gz", size: 19146957 },
  "win32-x64": { file: "piper_windows_amd64.zip", size: 22477236 },
};
const piperAsset = () => PIPER_ASSETS[`${process.platform}-${process.arch}`] ?? null;
const piperDirs = () => join(voicesDir(), "piper-bin");

export async function installPiper(log: Log = say) {
  const a = piperAsset();
  if (!a) throw new Error(`Piper has no download for ${process.platform}/${process.arch}.`);
  const archive = join(piperDirs(), a.file);
  log(`  Piper engine: ${a.file} (${(a.size / 1048576).toFixed(0)} MB)`);
  await download(`https://github.com/rhasspy/piper/releases/download/${PIPER_TAG}/${a.file}`, archive, { size: a.size }, a.file, log);
  const tar = IS_WIN ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";   // bsdtar also unpacks .zip
  rmSync(join(piperDirs(), "piper"), { recursive: true, force: true });
  sh(tar, [IS_WIN ? "-xf" : "-xzf", archive, "-C", piperDirs()]);
  rmSync(archive, { force: true });
  if (!piperManagedBin()) throw new Error("the Piper download did not contain the piper program");
  log("  ✓ Piper installed");
}
export const removePiper = () => rmSync(piperDirs(), { recursive: true, force: true });

export interface PiperVoice { key: string; language: string; languageCode: string; family: string; name: string; quality: string; speakers: number; sizeMB: number; installed: boolean }
const PIPER_CATALOG_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/voices.json";
const cacheDir = () => join(dataDir(), "cache");

/** Piper's voice catalog from Hugging Face, cached for a week (and used stale if offline). */
export async function piperCatalog(): Promise<Record<string, any>> {
  const f = join(cacheDir(), "piper-voices.json");
  const fresh = existsSync(f) && Date.now() - statSync(f).mtimeMs < 7 * 864e5;
  if (!fresh) {
    try { await download(PIPER_CATALOG_URL, f + ".new", {}, "Piper voice list", () => {}); rmSync(f, { force: true }); mkdirSync(cacheDir(), { recursive: true }); writeFileSync(f, readFileSync(f + ".new")); rmSync(f + ".new", { force: true }); }
    catch (e) { if (!existsSync(f)) throw new Error(`could not load the Piper voice list: ${(e as Error).message}`); }
  }
  return JSON.parse(readFileSync(f, "utf8"));
}

const piperVoicesDir = () => join(voicesDir(), "piper");
export const installedPiperKeys = (): string[] => piperVoiceDirs().flatMap(d => readdirSync(d).filter(n => n.endsWith(".onnx")).map(n => n.replace(/\.onnx$/, "")));

export async function listPiperVoices(opts: { family?: string; q?: string } = {}): Promise<PiperVoice[]> {
  const cat = await piperCatalog();
  const have = new Set(installedPiperKeys());
  const q = opts.q?.toLowerCase().trim();
  return Object.values(cat)
    .filter((v: any) => (!opts.family || v.language.family === opts.family) && (!q || `${v.key} ${v.language.name_english} ${v.language.country_english}`.toLowerCase().includes(q)))
    .map((v: any): PiperVoice => ({
      key: v.key, language: `${v.language.name_english} (${v.language.country_english})`, languageCode: v.language.code, family: v.language.family,
      name: v.name, quality: v.quality, speakers: v.num_speakers,
      sizeMB: Math.round(Object.entries<any>(v.files).filter(([p]) => p.endsWith(".onnx")).reduce((s, [, f]) => s + f.size_bytes, 0) / 1048576),
      installed: have.has(v.key),
    }))
    .sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name) || a.quality.localeCompare(b.quality));
}

export async function installPiperVoice(key: string, log: Log = say) {
  const v = (await piperCatalog())[key];
  if (!v) throw new Error(`unknown Piper voice "${key}"`);
  for (const [path, f] of Object.entries<any>(v.files)) {
    if (!/\.onnx(\.json)?$/.test(path)) continue;
    await download(`https://huggingface.co/rhasspy/piper-voices/resolve/main/${path}`, join(piperVoicesDir(), path.split("/").pop()!), { md5: f.md5_digest, size: f.size_bytes }, path.split("/").pop()!, log);
  }
  log(`  ✓ ${key} installed (licence varies by voice: check its model card on huggingface.co/rhasspy/piper-voices before monetizing)`);
}
export function removePiperVoice(key: string) {
  if (!/^[\w-]+$/.test(key)) throw new Error("bad voice name");
  for (const ext of [".onnx", ".onnx.json"]) rmSync(join(piperVoicesDir(), key + ext), { force: true });
}

// ───────────────────────── Renderer browser ─────────────────────────

/** A Chrome the renderer can use: the system one if present, else the one HyperFrames downloads into the data folder. */
export function browserStatus(): { source: "system" | "downloaded" | "missing"; path?: string } {
  const sys = chromePath();
  if (sys) return { source: "system", path: sys };
  const hf = hyperframesCmd();
  if (hf) {
    const r = spawnSync(hf[0], [...hf[1], "browser", "path"], { encoding: "utf8", env: browserEnv(), timeout: 30000 });
    const p = r.stdout?.trim().split("\n").pop() ?? "";
    if (r.status === 0 && p && existsSync(p)) return { source: "downloaded", path: p };
  }
  return { source: "missing" };
}
const browserEnv = () => ({ ...toolEnv(), HYPERFRAMES_CACHE_DIR: process.env.HYPERFRAMES_CACHE_DIR ?? join(dataDir(), "hyperframes") });
export function installBrowser(log: Log = say) {
  const hf = hyperframesCmd();
  if (!hf) throw new Error("HyperFrames is not installed (run npm install).");
  log("  downloading the renderer browser (about 150 MB)…");
  const r = spawnSync(hf[0], [...hf[1], "browser", "ensure"], { encoding: "utf8", env: browserEnv(), timeout: 900000 });
  log((r.stdout + r.stderr).trim().split("\n").slice(-3).join("\n"));
  if (r.status !== 0) throw new Error("the browser download failed");
}
export function removeBrowser() {
  const hf = hyperframesCmd();
  if (hf) spawnSync(hf[0], [...hf[1], "browser", "clear"], { encoding: "utf8", env: browserEnv(), timeout: 60000 });
}

// ───────────────────────── Style previews (.tar.xz from CI) ─────────────────────────

/** Release repositories in priority order (env override, package.json repository, then listed mirrors). */
export function releaseRepos(): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const norm = (u: string) => String(u).replace(/^git\+/, "").replace(/\.git$/, "").replace(/\/$/, "");
  return [...new Set([
    process.env.SHARK_SHORTS_STUDIO_REPO ?? process.env.SHORTS_STUDIO_REPO,
    pkg.repository?.url ?? pkg.repository,
    ...(pkg.sharkShortsStudio?.releaseRepos ?? []),
  ].filter(Boolean).map(r => norm(String(r)).replace(/^(?!https?:)/, "https://github.com/")))];
}

export const stylePreviewsDir = () => join(dataDir(), "style-previews");
const SAFE_STYLE_ID = /^[a-z0-9-]+$/;

export function stylePreviewVideoPath(id: string): string | null {
  if (!SAFE_STYLE_ID.test(id)) return null;
  const direct = join(stylePreviewsDir(), `${id}.mp4`);
  if (existsSync(direct)) return direct;
  const resolved = resolveStyleId(id);
  if (resolved !== id && SAFE_STYLE_ID.test(resolved)) {
    const f = join(stylePreviewsDir(), `${resolved}.mp4`);
    if (existsSync(f)) return f;
  }
  return null;
}

/** The 5-second sample clip that ships inside the Flutter app build, used when no newer download exists. */
export function bundledStylePreviewVideoPath(id: string): string | null {
  if (!SAFE_STYLE_ID.test(id)) return null;
  for (const cand of [id, resolveStyleId(id)]) {
    if (!SAFE_STYLE_ID.test(cand)) continue;
    const bundled = join(ROOT, "app", "assets", "previews", `${cand}.mp4`);
    if (existsSync(bundled)) return bundled;
  }
  return null;
}

export function stylePreviewPosterPath(id: string): string | null {
  if (!SAFE_STYLE_ID.test(id)) return null;
  for (const cand of [id, resolveStyleId(id)]) {
    if (!SAFE_STYLE_ID.test(cand)) continue;
    const dl = join(stylePreviewsDir(), `${cand}.webp`);
    if (existsSync(dl)) return dl;
    const bundledPoster = join(ROOT, "app", "assets", "styles", `${cand}.webp`);
    if (existsSync(bundledPoster)) return bundledPoster;
  }
  return null;
}

export function installedStylePreviews(): { installed: boolean; count: number; sha256?: string; version?: number; bytes?: number } {
  const dir = stylePreviewsDir();
  if (!existsSync(dir)) return { installed: false, count: 0 };
  const files = readdirSync(dir).filter(f => f.endsWith(".mp4"));
  let idx: any = null;
  try { idx = JSON.parse(readFileSync(join(dir, "style-previews.json"), "utf8")); } catch { /* partial */ }
  return {
    installed: files.length > 0,
    count: files.length,
    sha256: typeof idx?.sha256 === "string" ? idx.sha256 : undefined,
    version: typeof idx?.version === "number" ? idx.version : undefined,
    bytes: typeof idx?.bytes === "number" ? idx.bytes : undefined,
  };
}

/** Extract a .tar.xz archive using bundled/system Python's tarfile (no system `xz` required), falling back to `tar`. */
function extractTarXz(archive: string, destDir: string) {
  mkdirSync(destDir, { recursive: true });
  const py = bundled("python") ?? (hasBin("python3") ? "python3" : hasBin("python") ? "python" : null);
  if (py) {
    const r = spawnSync(py, ["-I", "-c", [
      "import os, sys, tarfile",
      "arc, dest = sys.argv[1], os.path.realpath(sys.argv[2])",
      "with tarfile.open(arc, 'r:xz') as tf:",
      "    for m in tf.getmembers():",
      "        if not (m.isfile() or m.isdir()): continue",
      "        out = os.path.realpath(os.path.join(dest, m.name))",
      "        if out != dest and not out.startswith(dest + os.sep): raise ValueError('unsafe path: ' + m.name)",
      "        tf.extract(m, dest)",
    ].join("\n"), archive, destDir], { encoding: "utf8", env: toolEnv() });
    if (r.status === 0) return;
    // If Python lacked lzma support on an unusual system build, fall through to tar.
  }
  const tar = IS_WIN ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  sh(tar, [IS_WIN ? "-xf" : "-xJf", archive, "-C", destDir]);
}

export async function installStylePreviews(log: Log = say) {
  return installTarXzPack({
    label: "style previews",
    envOverride: process.env.SHARK_SHORTS_STUDIO_PREVIEWS_URL,
    tag: "style-previews",
    indexName: "style-previews.json",
    destDir: stylePreviewsDir(),
    extCount: ".mp4",
    noun: "clips",
  }, log);
}

/** Generate 5s @ 24fps 480p previews + WebP posters from the upstream explainer-video demos into the app data directory. */
export async function generateStylePreviews(
  opts: { only?: string[]; missingOnly?: boolean; force?: boolean; syncPosters?: boolean; budgetKb?: number; workers?: number } = {},
  log: Log = say,
): Promise<{ count: number; totalBytes: number; dir: string }> {
  const out = stylePreviewsDir();
  mkdirSync(out, { recursive: true });
  const postersDest = join(ROOT, "app", "assets", "styles");
  if (opts.syncPosters !== false) mkdirSync(postersDest, { recursive: true });

  const all = listArtStyles();
  const targets = all.filter(s => (!opts.only?.length || opts.only.includes(s.id)) && (!opts.missingOnly || !existsSync(join(out, `${s.id}.mp4`))));
  const budget = Math.max(250, Number(opts.budgetKb ?? 1200)) * 1024;
  const workers = Math.max(1, Math.min(3, Number(opts.workers ?? 3) || 3));
  const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

  let manifest: Record<string, any> = {};
  try {
    const existing = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    if (existing?.styles && typeof existing.styles === "object") manifest = { ...existing.styles };
  } catch { /* fresh manifest */ }

  log(`  generating ${targets.length} style preview(s) (5s @ ${PREVIEW.fps}fps ${PREVIEW.width}w, ${workers} browser workers)…`);
  const needsBrowser = targets.some(s => !!s.explainerExample);
  const failures: string[] = [];
  let done = 0;
  let totalBytes = 0;

  let cursor = 0;
  const workerCount = needsBrowser ? Math.min(workers, Math.max(1, targets.length)) : 1;
  const worker = async () => {
    // Each worker gets its own browser instance so Puppeteer Page.captureScreenshot never deadlocks across WebGL tabs.
    const ctx = needsBrowser ? await createPreviewRenderContext() : undefined;
    try {
      while (cursor < targets.length) {
        const s = targets[cursor++];
        const mp4File = join(out, `${s.id}.mp4`);
        const webpFile = join(out, `${s.id}.webp`);
        const hash = styleContentHash(s);
        if (!opts.force && existsSync(mp4File) && existsSync(webpFile) && manifest[s.id]?.contentHash === hash) {
          done++;
          totalBytes += statSync(mp4File).size;
          if (opts.syncPosters !== false) copyFileSync(webpFile, join(postersDest, `${s.id}.webp`));
          log(`  ✓ [${done}/${targets.length}] ${s.id} · cached (${(statSync(mp4File).size / 1024).toFixed(0)} KB)`);
          continue;
        }
        const t0 = Date.now();
        try {
          const r = await renderStylePreview(s.id, out, () => {}, ctx);
          const c = checkPreview(r.mp4, { maxBytes: budget });
          totalBytes += c.metrics.bytes;
          if (c.ok) {
            if (opts.syncPosters !== false) copyFileSync(r.poster, join(postersDest, `${s.id}.webp`));
            manifest[s.id] = {
              mp4: `${s.id}.mp4`,
              poster: `${s.id}.webp`,
              bytes: c.metrics.bytes,
              posterBytes: statSync(r.poster).size,
              sha256: sha(r.mp4),
              contentHash: r.contentHash,
              metrics: c.metrics,
            };
          } else {
            rmSync(r.mp4, { force: true });
          }
          done++;
          if (done % 5 === 0) {
            writeFileSync(join(out, "manifest.json"), JSON.stringify({ version: PREVIEW_VERSION, spec: PREVIEW, styles: manifest }, null, 2) + "\n");
          }
          const kb = (c.metrics.bytes / 1024).toFixed(0);
          const sec = ((Date.now() - t0) / 1000).toFixed(0);
          log(`  ${c.ok ? "✓" : "✗"} [${done}/${targets.length}] ${s.id} · ${kb} KB · motion ${c.metrics.motion} (${sec}s)${c.ok ? "" : ` → ${c.problems.join("; ")}`}`);
          if (!c.ok) failures.push(`${s.id}: ${c.problems.join("; ")}`);
        } catch (e: any) {
          done++;
          const msg = String(e?.message ?? e);
          log(`  ✗ [${done}/${targets.length}] ${s.id}: ${msg}`);
          failures.push(`${s.id}: ${msg}`);
        }
      }
    } finally {
      if (ctx) await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  rmSync(join(out, "_work"), { recursive: true, force: true });

  const ordered: Record<string, any> = {};
  for (const id of Object.keys(manifest).sort()) {
    if (existsSync(join(out, `${id}.mp4`)) && existsSync(join(out, `${id}.webp`))) ordered[id] = manifest[id];
  }
  writeFileSync(join(out, "manifest.json"), JSON.stringify({ version: PREVIEW_VERSION, spec: PREVIEW, styles: ordered }, null, 2) + "\n");
  writeFileSync(join(out, "style-previews.json"), JSON.stringify({
    version: PREVIEW_VERSION,
    source: "local-render",
    styles: Object.keys(ordered).length,
    bytes: Object.values(ordered).reduce((sum: number, m: any) => sum + Number(m.bytes ?? 0), 0),
    spec: PREVIEW,
  }, null, 2) + "\n");

  if (failures.length) {
    throw new Error(`${failures.length} style preview(s) failed: ${failures.slice(0, 5).join("; ")}`);
  }
  log(`  ✓ ${Object.keys(ordered).length} style previews & screenshots ready`);
  return { count: Object.keys(ordered).length, totalBytes, dir: out };
}

export function removeStylePreviews() {
  rmSync(stylePreviewsDir(), { recursive: true, force: true });
}

// ───────────────────────── CC0 Sound Effects & Transitions Pack ─────────────────────────

export const audioPackDir = () => join(dataDir(), "audio-pack");

export function installedAudioPack(): { installed: boolean; count: number; sha256?: string } {
  const dir = audioPackDir();
  if (!existsSync(dir)) return { installed: false, count: 0 };
  const files = readdirSync(dir).filter(f => /\.(ogg|wav|mp3|m4a)$/i.test(f));
  let idx: any = null;
  try { idx = JSON.parse(readFileSync(join(dir, "audio-pack.json"), "utf8")); } catch { /* partial */ }
  return { installed: files.length > 0, count: files.length, sha256: typeof idx?.sha256 === "string" ? idx.sha256 : undefined };
}

export async function installAudioPack(log: Log = say) {
  return installTarXzPack({
    label: "CC0 audio pack",
    envOverride: process.env.SHARK_SHORTS_STUDIO_AUDIO_URL,
    tag: "audio-pack",
    indexName: "audio-pack.json",
    destDir: audioPackDir(),
    extCount: ".ogg",
    noun: "sounds",
  }, log);
}

export function removeAudioPack() {
  rmSync(audioPackDir(), { recursive: true, force: true });
}

async function installTarXzPack(
  o: { label: string; envOverride?: string; tag: string; indexName: string; destDir: string; extCount: string; noun: string },
  log: Log,
) {
  const override = o.envOverride?.replace(/\/+$/, "");
  const bases = override ? [override] : releaseRepos().map(r => `${r}/releases/download/${o.tag}`);
  if (!bases.length) throw new Error("No release repository is configured.");

  let idx: any = null, baseUsed = "";
  const errors: string[] = [];
  for (const base of bases) {
    try {
      const r = await fetch(`${base}/${o.indexName}`, { redirect: "follow" });
      if (!r.ok) { errors.push(`${base}: HTTP ${r.status}`); continue; }
      const parsed = await r.json();
      if (typeof parsed?.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(parsed.sha256) || typeof parsed?.file !== "string") {
        errors.push(`${base}: invalid ${o.indexName}`); continue;
      }
      idx = parsed; baseUsed = base; break;
    } catch (e: any) {
      errors.push(`${base}: ${e.message}`);
    }
  }
  if (!idx) throw new Error(`Could not fetch ${o.label} index (${errors.slice(-2).join("; ")})`);

  let curSha: string | undefined;
  try { curSha = JSON.parse(readFileSync(join(o.destDir, o.indexName), "utf8")).sha256; } catch { /* not installed */ }
  if (existsSync(o.destDir) && curSha === idx.sha256) {
    const count = readdirSync(o.destDir).filter(f => f.endsWith(o.extCount) || /\.(ogg|wav|mp3|mp4)$/i.test(f)).length;
    if (count > 0) { log(`  ✓ ${o.label} already up to date (${count} ${o.noun})`); return; }
  }

  const archiveName = String(idx.file).replace(/[^a-zA-Z0-9._-]/g, "");
  if (!archiveName) throw new Error(`invalid archive filename in ${o.indexName}`);
  const archive = join(cacheDir(), archiveName);
  log(`  ${o.label}: ${idx.styles ?? idx.count ?? "?"} ${o.noun} (${typeof idx.bytes === "number" ? (idx.bytes / 1048576).toFixed(1) : "?"} MB)`);
  await download(`${baseUsed}/${archiveName}`, archive, { sha256: idx.sha256, size: typeof idx.bytes === "number" ? idx.bytes : undefined }, archiveName, log);

  const stage = `${o.destDir}.tmp`;
  rmSync(stage, { recursive: true, force: true });
  extractTarXz(archive, stage);
  writeFileSync(join(stage, o.indexName), JSON.stringify(idx, null, 2) + "\n");
  rmSync(archive, { force: true });
  rmSync(o.destDir, { recursive: true, force: true });
  renameSync(stage, o.destDir);
  const count = readdirSync(o.destDir).filter(f => f.endsWith(o.extCount) || /\.(ogg|wav|mp3|mp4)$/i.test(f)).length;
  log(`  ✓ ${count} ${o.noun} ready`);
}

// ───────────────────────── Tools, data folder ─────────────────────────

function version(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 10000, env: toolEnv() });
  return ((r.stdout || r.stderr || "").split("\n")[0] ?? "").trim().slice(0, 80);
}
function toolsView() {
  const ff = bundled("ffmpeg"), fp = bundled("ffprobe"), py = bundled("python");
  return [
    { name: "Node.js", source: "app", detail: process.version },
    { name: "ffmpeg", source: ff ? "bundled" : hasBin("ffmpeg") ? "system" : "missing", detail: ff || hasBin("ffmpeg") ? version(ff ?? "ffmpeg", ["-version"]).replace(/^ffmpeg version /, "") : "install ffmpeg" },
    { name: "ffprobe", source: fp ? "bundled" : hasBin("ffprobe") ? "system" : "missing", detail: "" },
    { name: "Python (voice)", source: py ? "bundled" : existsSync(venvBin("python")) ? "managed" : "missing", detail: py ? version(py, ["--version"]) : existsSync(venvBin("python")) ? version(venvBin("python"), ["--version"]) : "created when you install the voice" },
  ];
}

export function dirSize(dir: string): number {
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    n += e.isDirectory() ? dirSize(p) : (() => { try { return statSync(p).size; } catch { return 0; } })();
  }
  return n;
}
const mb = (b: number) => Math.round(b / 1048576);

export async function moveDataDir(to: string, move: boolean, log: Log = say) {
  const from = dataDir();
  if (!to || !/^([a-zA-Z]:)?[\\/]/.test(to)) throw new Error("Give a full folder path.");
  const norm = (p: string) => p.replace(/[\\/]+$/, "");
  if (norm(to).startsWith(norm(from) + "/") || norm(to).startsWith(norm(from) + "\\")) throw new Error("Choose a folder outside the current data folder.");
  mkdirSync(to, { recursive: true });
  if (move && from !== to && existsSync(from)) {
    log(`  copying ${mb(dirSize(from))} MB to ${to}…`);
    cpSync(from, to, { recursive: true });
    setConfiguredDataDir(to);
    rmSync(from, { recursive: true, force: true });
    log("  ✓ moved");
  } else {
    setConfiguredDataDir(to);
    log("  ✓ folder changed (downloads are not copied; install again here if needed)");
  }
}

// ───────────────────────── the view and the dispatcher ─────────────────────────

export interface Resource { id: string; group: string; title: string; description: string; license: string; commercial: "yes" | "check"; status: "installed" | "missing" | "info"; detail?: string; sizeMB?: number; [k: string]: unknown }

export function resourcesView() {
  const models = installedKokoroModels(), voices = new Set(installedKokoroVoices());
  const kokoroReady = !!kokoroFiles();
  const piperBin = piperManagedBin(), asset = piperAsset();
  const br = browserStatus();
  const prev = installedStylePreviews();
  const aud = installedAudioPack();
  const dir = dataDir();
  let freeGB: number | null = null;
  try { const s = statfsSync(existsSync(dir) ? dir : dirname(dir)); freeGB = Math.round((s.bavail * s.bsize) / 1e8) / 10; } catch { /* unknown */ }
  const items: Resource[] = [
    { id: "kokoro-model", group: "Voice", title: "Kokoro voice model", description: "The free, natural narrator. Runs on this computer's CPU. Pick the full model, or the half-size one for small disks.", license: "Apache-2.0", commercial: "yes",
      status: models.length ? "installed" : "missing", detail: models.length ? models.map(v => KOKORO_MODELS[v].label).join(" + ") : undefined,
      variants: (Object.keys(KOKORO_MODELS) as KokoroVariant[]).map(v => ({ id: v, label: KOKORO_MODELS[v].label, sizeMB: KOKORO_MODELS[v].mb, installed: models.includes(v) })) },
    { id: "kokoro-voices", group: "Voice", title: "Kokoro narrators (by language)", description: "English voices come with the model. Add other languages as you need them (each is about 1 MB).", license: "Apache-2.0", commercial: "yes",
      status: kokoroReady ? "installed" : "missing", needsModel: !models.length,
      packs: KOKORO_PACKS.map(p => ({ id: p.id, label: p.label, base: p.base, voices: Object.keys(p.voices), installed: Object.keys(p.voices).every(v => voices.has(v)) })) },
    { id: "piper", group: "Voice", title: "Piper voice engine", description: "A lighter second engine with hundreds of voices in many languages. Optional.", license: "MIT (bundles espeak-ng, GPL-3.0)", commercial: "yes",
      status: piperBin ? "installed" : "missing", sizeMB: asset ? mb(asset.size) : undefined, available: !!asset, detail: asset ? undefined : `no download for ${process.platform}/${process.arch}` },
    { id: "piper-voices", group: "Voice", title: "Piper voices", description: "Browse by language and install the ones you want. Each voice has its own licence: read its model card before using it in monetized videos.", license: "varies by voice", commercial: "check",
      status: installedPiperKeys().length ? "installed" : "missing", installed: installedPiperKeys(), needsEngine: !piperBin && !hasBin("piper") },
    { id: "browser", group: "Rendering", title: "Renderer browser", description: "Chrome draws every frame of the video. A system Chrome, Chromium or Edge is used when there is one; otherwise this downloads a private copy.", license: "Chrome for Testing (Google terms)", commercial: "yes",
      status: br.source === "missing" ? "missing" : "installed", detail: br.source === "system" ? `using system browser: ${br.path}` : br.source === "downloaded" ? "private copy downloaded" : undefined, sizeMB: 150, source: br.source },
    { id: "style-previews", group: "Catalog", title: "Style previews", description: "Short 5-second video loops and WebP screenshots showing every art style in motion. Still posters ship built in.", license: "Generated locally from this repository's MIT styles", commercial: "yes",
      status: prev.installed ? "installed" : "missing", detail: prev.installed ? `${prev.count} / ${listArtStyles().length} video loops installed (${mb(dirSize(stylePreviewsDir()))} MB)` : "posters built in; generate all 132 moving previews locally or download the archive", sizeMB: prev.installed ? mb(dirSize(stylePreviewsDir())) : 60, count: prev.count, total: listArtStyles().length },
    { id: "audio-pack", group: "Audio", title: "Sound effects pack (CC0)", description: "Curated public-domain (CC0-1.0) swishes, transitions, UI clicks and room tones for code-drawn videos.", license: "CC0-1.0 (doorlessai/stickman-video-director & elvarofficial/teardown)", commercial: "yes",
      status: aud.installed ? "installed" : "missing", detail: aud.installed ? `${aud.count} sound files installed` : "optional; zero attribution required", sizeMB: aud.installed ? mb(dirSize(audioPackDir())) : 6, count: aud.count },
    { id: "tools", group: "Tools", title: "Built-in tools", description: "What the engine runs with. The installed app carries its own copies, isolated from anything else on this computer.", license: "Node MIT · Python PSF · FFmpeg GPL-3.0", commercial: "yes", status: "info", tools: toolsView() },
  ];
  return { dataDir: dir, dataSizeMB: mb(dirSize(dir)), freeGB, bundled: !!(bundled("ffmpeg") || bundled("python")), items };
}

/** Run an install/remove from the CLI or a background job. */
export async function runResource(action: "install" | "remove", id: string, params: Record<string, any> = {}, log: Log = say) {
  switch (`${action}:${id}`) {
    case "install:kokoro-model": return installKokoroModel(params.variant ?? "full", log);
    case "install:kokoro-voices": return installKokoroPacks(params.packs ?? (params.pack ? [params.pack] : []), log);
    case "install:kokoro": return installKokoro({ variant: params.variant, packs: params.packs }, log);
    case "install:piper": return installPiper(log);
    case "install:piper-voices": return installPiperVoice(String(params.key ?? ""), log);
    case "install:browser": return installBrowser(log);
    case "install:style-previews": {
      if (params?.mode === "local" || params?.local === true) {
        return generateStylePreviews({
          only: Array.isArray(params.only) ? params.only.map(String) : undefined,
          missingOnly: !!params.missingOnly,
          syncPosters: params.syncPosters !== false,
          budgetKb: Number(params.budgetKb ?? 1200),
          workers: Number(params.workers ?? 3),
        }, log);
      }
      return installStylePreviews(log);
    }
    case "install:audio-pack": return installAudioPack(log);
    case "remove:kokoro-model": return removeKokoroModel(params.variant ?? "full");
    case "remove:kokoro-voices": return removeKokoroPack(String(params.pack ?? ""));
    case "remove:piper": return removePiper();
    case "remove:piper-voices": return removePiperVoice(String(params.key ?? ""));
    case "remove:browser": return removeBrowser();
    case "remove:style-previews": return removeStylePreviews();
    case "remove:audio-pack": return removeAudioPack();
    default: throw new Error(`can't ${action} "${id}"`);
  }
}
export const RESOURCE_IDS = ["kokoro", "kokoro-model", "kokoro-voices", "piper", "piper-voices", "browser", "style-previews", "audio-pack"];
