/**
 * Resolve, bootstrap and read the external doorlessai/explainer-video engine.
 * The wrapper treats that repository as the source of truth for the 132 styles,
 * their skill instructions, runtime and demo scenes.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, WORK, log, runAsync, slugify } from "../lib/util.ts";
import { chromePath } from "../lib/paths.ts";

/** The version of the library this project is tested against (style-map.json names its styles). */
const EXPLAINER_COMMIT = "47369c4ae24036b039a5edf14ee260b03a516355";

export interface RepoStyleRef {
  /** Upstream style slug under styles/<slug>/. */
  slug: string;
  dir: string;
  station: string;
  category: string;
  meta: Record<string, any>;
  styleDocPath: string;
  demoPath: string;
}

export function defaultExplainerRoot(): string {
  return join(homedir(), ".cache", "doorlessai", "explainer-video");
}

export function explainerRoot(): string {
  return resolve(process.env.EXPLAINER_ROOT?.trim() || defaultExplainerRoot());
}

export function explainerRepoStatus(root = explainerRoot()) {
  const stage = join(root, "core", "runtime", "stage.js");
  const stylesDir = join(root, "styles");
  const three = join(root, "node_modules", "three", "build", "three.module.js");
  return {
    root,
    cloned: existsSync(join(root, ".git")) || existsSync(stage),
    ready: existsSync(stage) && existsSync(stylesDir) && existsSync(three),
    stage,
    stylesDir,
    three,
  };
}

/**
 * Make sure the engine repo exists and has its npm dependencies.
 * By default it bootstraps into ~/.cache/doorlessai/explainer-video like the upstream skill says.
 */
export async function ensureExplainerRepo(o: { root?: string; bootstrap?: boolean; logSteps?: boolean } = {}): Promise<string> {
  const root = o.root ? resolve(o.root) : explainerRoot();
  const status = explainerRepoStatus(root);
  if (status.ready) return root;
  if (o.bootstrap === false) {
    throw new Error(`explainer-video engine is not ready at ${root}. Run: npm run explainer:setup`);
  }
  if (!existsSync(join(root, "core", "runtime", "stage.js"))) {
    if (o.logSteps !== false) log.step(`cloning explainer-video into ${root}`);
    mkdirSync(dirname(root), { recursive: true });
    const r = await runAsync("git", ["clone", "--depth", "1", "https://github.com/doorlessai/explainer-video.git", root], { timeout: 180_000 });
    if (r.status !== 0) throw new Error(`git clone failed: ${(r.stderr || r.stdout).slice(-500)}`);
    for (const args of [["fetch", "--depth", "1", "origin", EXPLAINER_COMMIT], ["checkout", "--quiet", EXPLAINER_COMMIT]]) {
      const pin = await runAsync("git", ["-C", root, ...args], { timeout: 180_000 });
      if (pin.status !== 0) throw new Error(`git ${args[0]} failed: ${(pin.stderr || pin.stdout).slice(-500)}`);
    }
  }
  if (!existsSync(join(root, "node_modules", "three", "build", "three.module.js"))) {
    if (o.logSteps !== false) log.step("installing explainer-video dependencies");
    const r = await runAsync(process.platform === "win32" ? "npm.cmd" : "npm", ["--prefix", root, "install"], { timeout: 600_000 });
    if (r.status !== 0) throw new Error(`npm install failed in ${root}: ${(r.stderr || r.stdout).slice(-500)}`);
  }
  const next = explainerRepoStatus(root);
  if (!next.ready) throw new Error(`explainer-video engine is still incomplete at ${root}: missing ${!existsSync(next.stage) ? "core/runtime/stage.js" : ""} ${existsSync(next.stage) && !existsSync(next.stylesDir) ? "styles/" : ""} ${existsSync(next.stage) && existsSync(next.stylesDir) && !existsSync(next.three) ? "node_modules/three" : ""}`.trim());
  return root;
}

/** Synchronous guard for catalog loading; calls usually follow ensureExplainerRepo() or normal CLI boot. */
export function requireExplainerRoot(root = explainerRoot()): string {
  const s = explainerRepoStatus(root);
  if (!s.ready) {
    const missing = !existsSync(s.stage) ? "core/runtime/stage.js" : !existsSync(s.stylesDir) ? "styles/" : "node_modules/three/build/three.module.js";
    throw new Error(`explainer-video engine not found at ${root} (missing ${missing}). Run: npm run explainer:setup (or set EXPLAINER_ROOT).`);
  }
  return s.root;
}

/** Read all upstream style directories sorted by slug. */
export function listRepoStyles(root = requireExplainerRoot()): RepoStyleRef[] {
  const dir = join(root, "styles");
  return readdirSync(dir)
    .filter(name => existsSync(join(dir, name, "style.json")))
    .sort()
    .map(slug => {
      const styleDir = join(dir, slug);
      const meta = JSON.parse(readFileSync(join(styleDir, "style.json"), "utf8"));
      const category = String(meta.station ?? "").replace(/^\d+-/, "") || "creative-brand";
      return {
        slug,
        dir: styleDir,
        station: String(meta.station ?? ""),
        category,
        meta,
        styleDocPath: join(styleDir, "STYLE.md"),
        demoPath: join(styleDir, "demo", "index.html"),
      };
    });
}

export function repoStyle(root: string, slug: string): RepoStyleRef | null {
  const dir = join(root, "styles", slug);
  if (!/^[a-z0-9-]+$/.test(slug) || !existsSync(join(dir, "style.json"))) return null;
  const meta = JSON.parse(readFileSync(join(dir, "style.json"), "utf8"));
  return {
    slug,
    dir,
    station: String(meta.station ?? ""),
    category: String(meta.station ?? "").replace(/^\d+-/, "") || "creative-brand",
    meta,
    styleDocPath: join(dir, "STYLE.md"),
    demoPath: join(dir, "demo", "index.html"),
  };
}

export function readRepoStyleDoc(slug: string, root = explainerRoot()): string {
  const ref = repoStyle(root, slug);
  if (!ref || !existsSync(ref.styleDocPath)) return "";
  return readFileSync(ref.styleDocPath, "utf8");
}

export function readRepoStyleDemo(slug: string, root = explainerRoot()): string {
  const ref = repoStyle(root, slug);
  if (!ref || !existsSync(ref.demoPath)) return "";
  return readFileSync(ref.demoPath, "utf8");
}

export function readSkillDoc(name: "SKILL.md" | "references/director-playbook.md" | "references/retention-hooks.md" | "references/dual-aspect-qa.md" | "references/audio-tts-guide.md", root = explainerRoot()): string {
  const p = join(root, "skills", "explainer-video", name);
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}

/** Import an ES module living inside the explainer-video repo (resolves its own node_modules). */
export async function importRepoModule<T = any>(root: string, relPath: string): Promise<T> {
  // The library looks for Chrome under its own variable: hand it the one the rest of the engine uses, or
  // Playwright goes looking for a download of its own.
  const chrome = chromePath();
  if (chrome) process.env.CHROME_PATH ??= chrome;
  return await import(pathToFileURL(join(root, relPath)).href) as T;
}

/** Stage a generated scene HTML under <repo>/.shark/<id>/index.html so /core/... imports resolve. */
export function stageSceneHtml(root: string, id: string, html: string): { relTarget: string; absPath: string } {
  // Two hosted customers can have a project with the same name; their pages must never share a folder.
  const safe = `${slugify(id) || "scene"}-${createHash("sha256").update(WORK).digest("hex").slice(0, 10)}`;
  const absPath = join(root, ".shark", safe, "index.html");
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, html);
  return { relTarget: `.shark/${safe}/index.html`, absPath };
}

export function cleanSharkStage(root: string, id?: string) {
  // Caller can wipe individual scene folders if desired; never removes repo assets.
  const base = join(root, ".shark");
  if (!existsSync(base)) return;
  if (id) writeFileSync(join(base, ".keep"), "");
}
