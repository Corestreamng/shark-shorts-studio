/**
 * One command per product. Tests first; anything that fails stops the release.
 *
 *   npm run release:cpanel -- https://your-domain     dist/shorts-studio-<version>-cpanel.tar.gz, for saas/update.sh
 *   npm run release:vps -- https://your-domain        two Docker images, for the Compose file in saas/docker
 *
 *   npm run release:selfhost                          the version tag; GitHub then builds the installers, the APK and the image
 *
 * The first two build the web app and the signed Android app from the same version (package.json).
 *   --no-android   leave the Android app out
 *   --pack-only    no tests and no app build: for testing the release itself. update.sh refuses such a package.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const target = args[0];
const url = args.find(a => a.startsWith("https://"))?.replace(/\/$/, "") ?? process.env.SAAS_URL?.replace(/\/$/, "") ?? "";
const packOnly = args.includes("--pack-only");
const android = !packOnly && !args.includes("--no-android");
const opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const version = opt("--version") ?? JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version as string;
const out = resolve(opt("--out") ?? join(ROOT, "dist"));
const stop = (m: string): never => { console.error(`\n✗ ${m}`); process.exit(1); };

if (target !== "cpanel" && target !== "vps" && target !== "selfhost") stop("Say where: npm run release:cpanel -- https://your-domain, npm run release:vps -- https://your-domain, or npm run release:selfhost");
if (!url && !packOnly && target !== "selfhost") stop("Add the address of the service, for example: npm run release:cpanel -- https://shorts.example.com");

const capture = (cmd: string, a: string[]) => spawnSync(cmd, a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).stdout?.trim() ?? "";

/** Runs a step with its output kept aside; shown only when it fails. */
function step(name: string, cmd: string, a: string[], cwd = ROOT, env: Record<string, string> = {}): Promise<void> {
  const t = Date.now();
  return new Promise((ok, no) => {
    let log = "";
    const p = spawn(cmd, a, { cwd, env: { ...process.env, ...env } });
    const keep = (d: Buffer) => { log = (log + d).slice(-20_000); };
    p.stdout.on("data", keep); p.stderr.on("data", keep);
    p.on("error", e => no(new Error(`${name}: ${e.message}`)));
    p.on("close", c => {
      if (c === 0) { console.log(`  ✓ ${name} (${Math.round((Date.now() - t) / 1000)}s)`); ok(); }
      else no(new Error(`${name} failed:\n${log.split("\n").slice(-60).join("\n")}`));
    });
  });
}

async function all(steps: Promise<void>[]) {
  const r = await Promise.allSettled(steps);
  const bad = r.filter(x => x.status === "rejected") as PromiseRejectedResult[];
  if (bad.length) stop(bad.map(b => b.reason.message).join("\n\n"));
}

const commit = capture("git", ["rev-parse", "--short", "HEAD"]);
const changed = capture("git", ["status", "--porcelain", "--untracked-files=no"]);
if (changed && !packOnly) stop(`Commit your changes first, so this release can be made again later:\n${changed}`);
const pub = readFileSync(join(ROOT, "app", "pubspec.yaml"), "utf8").match(/^version:\s*([\d.]+)\+(\d+)/m);
if (!packOnly && pub?.[1] !== version) stop(`package.json says ${version} but app/pubspec.yaml says ${pub?.[1]}. Make them the same: npm run set-version -- ${version}`);
if (target === "selfhost") { await selfhost(); process.exit(0); }

console.log(`▶ ${target} release ${version} (${commit || "no git"})`);
if (!packOnly) {
  console.log("Tests");
  await all([
    step("engine tests", "npm", ["test"]),
    step("app tests", "bash", ["-c", "flutter pub get && flutter analyze && flutter test"], join(ROOT, "app")),
  ]);
  await all([step("website tests", "npm", ["run", "test:saas"])]); // on its own: it starts a database and makes videos
  console.log("Apps");
  await all([step("web app", "bash", ["scripts/build-saas.sh", url, "web"])]);
  if (android) {
    if (!existsSync(join(ROOT, "app", "android", "key.properties"))) stop("app/android/key.properties is missing, so the Android app cannot be signed. See docs/ANDROID.md, or add --no-android.");
    // Build sequentially: two parallel Flutter/Gradle commands contend for the startup lock and double temp disk use.
    await all([step("Android app bundle (.aab)", "bash", ["scripts/build-saas.sh", url, "android"])]);
    await all([step("Android APK (.apk)", "bash", ["scripts/build-saas.sh", url, "apk"])]);
    mkdirSync(out, { recursive: true });
    const apkOut = join(ROOT, "app/build/app/outputs/flutter-apk");
    const apkSrc = existsSync(join(apkOut, "app-arm64-v8a-release.apk"))
      ? join(apkOut, "app-arm64-v8a-release.apk")
      : join(apkOut, "app-release.apk");
    const apkSize = statSync(apkSrc).size;
    copyFileSync(join(ROOT, "app/build/app/outputs/bundle/release/app-release.aab"), join(out, `shark-shorts-${version}.aab`));
    copyFileSync(apkSrc, join(out, `shark-shorts-${version}.apk`));
    const apkDir = join(ROOT, "saas/public/apk");
    mkdirSync(apkDir, { recursive: true });
    copyFileSync(apkSrc, join(apkDir, "shark-shorts.apk"));
    writeFileSync(join(apkDir, "version.json"), JSON.stringify({ version, file: "shark-shorts.apk", sizeBytes: apkSize }, null, 2) + "\n");
    console.log(`  ✓ Android APK bundled at saas/public/apk/shark-shorts.apk (${Math.round(apkSize / 1e6)} MB) and copied to ${out}`);
  }
}

const release = { version, commit, builtAt: new Date().toISOString(), target, tested: !packOnly };
mkdirSync(out, { recursive: true });
if (target === "cpanel") await cpanel(); else await vps();

/** The self-host release is built by .github/workflows/release.yml when the tag arrives, on the repository named as homepage. */
async function selfhost() {
  const tag = `v${version}`;
  const home = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).homepage as string;
  const path = new URL(home).pathname.toLowerCase();
  const remote = opt("--remote") ?? capture("git", ["remote", "-v"]).split("\n").find(l => l.toLowerCase().includes(`${path}.git`) || l.toLowerCase().includes(`${path} `))?.split("\t")[0];
  if (!remote) return stop(`No git remote points at ${home}. Add it, or name one with --remote.`);
  const branch = capture("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== "main") stop(`Releases are made from main; this is ${branch}.`);
  if (capture("git", ["tag", "-l", tag])) stop(`${tag} exists already. Choose the next version: npm run set-version -- x.y.z`);
  const seen = spawnSync("git", ["ls-remote", "--tags", remote, tag], { cwd: ROOT, encoding: "utf8" });
  if (seen.status !== 0) stop(`Cannot reach ${remote}: ${seen.stderr}`);
  if (seen.stdout.trim()) stop(`${tag} is published already on ${remote}. Choose the next version: npm run set-version -- x.y.z`);
  console.log(`▶ self-host release ${version} (${commit}) to ${remote}`);
  if (packOnly) { console.log("  ✓ checks only, no tag made"); return; }
  await all([
    step("engine tests", "npm", ["test"]),
    step("app tests", "bash", ["-c", "flutter pub get && flutter analyze && flutter test"], join(ROOT, "app")),
  ]);
  await all([step(`tag ${tag}`, "git", ["tag", "-a", tag, "-m", `Shark Shorts Studio ${tag}`])]);
  console.log(`\nNothing is published yet. This sends it to GitHub, which builds and publishes everything:\n  git push ${remote} main ${tag}\nChanged your mind: git tag -d ${tag}`);
}

async function cpanel() {
  // Only files git knows, so nothing private on this computer can slip in.
  const want = [/^(package(-lock)?\.json|THIRD_PARTY_NOTICES\.md)$/, /^(src|formats|styles|branding|saas)\//, /^config\/studio\.json$/, /^scripts\/explainer-setup\.ts$/, /^app\/assets\/(styles|previews|fonts)\//];
  const not = [/^saas\/(tests|docker)\//, /^src\/saas\/worker\.ts$/];
  const files = capture("git", ["ls-files", "--cached", "--others", "--exclude-standard"]).split("\n").filter(f => want.some(r => r.test(f)) && !not.some(r => r.test(f)) && existsSync(join(ROOT, f)));
  if (existsSync(join(ROOT, "saas/public/app/index.html"))) files.push(...capture("find", ["saas/public/app", "-type", "f"]).split("\n"));
  else if (!packOnly) stop("saas/public/app is missing");
  if (existsSync(join(ROOT, "saas/public/apk/shark-shorts.apk"))) files.push(...capture("find", ["saas/public/apk", "-type", "f"]).split("\n"));
  const secret = files.find(f => /(^|\/)(\.env|key\.properties|.*\.jks|.*\.p8|admin_credentials\.json)$/.test(f));
  if (secret) stop(`refusing to pack ${secret}`);
  files.push("saas/RELEASE.json", "saas/MANIFEST");
  files.sort();

  const extra = mkdtempSync(join(tmpdir(), "release-"));
  const file = join(out, `shorts-studio-${version}-cpanel.tar.gz`);
  try {
    mkdirSync(join(extra, "saas"));
    writeFileSync(join(extra, "saas/RELEASE.json"), JSON.stringify(release, null, 2) + "\n");
    writeFileSync(join(extra, "saas/MANIFEST"), files.join("\n") + "\n");
    writeFileSync(join(extra, "list"), files.filter(f => !/^saas\/(RELEASE\.json|MANIFEST)$/.test(f)).join("\n") + "\n");
    // .tar.gz: cPanel's upload scanner calls the same files in a .zip a virus.
    const r = spawnSync("tar", ["-I", packOnly ? "gzip -1" : "gzip -9", "-cf", `${file}.part`, "--owner=0", "--group=0", "-C", extra, "saas/RELEASE.json", "saas/MANIFEST", "-C", ROOT, "-T", join(extra, "list")], { encoding: "utf8" });
    if (r.status !== 0) stop(`tar: ${r.stderr}`);
  } finally { rmSync(extra, { recursive: true, force: true }); }
  renameSync(`${file}.part`, file);
  const h = createHash("sha256");
  for await (const c of createReadStream(file)) h.update(c as Buffer);
  const sum = h.digest("hex");
  writeFileSync(`${file}.sha256`, `${sum}  ${file.split("/").pop()}\n`);
  console.log(`\n✓ ${file} (${Math.round(statSync(file).size / 1e6)} MB, ${files.length} files)\n  SHA-256 ${sum}`);
  console.log(`\nOn the server, after uploading it to your home folder:\n  tar -xzf ~/${file.split("/").pop()} saas/update.sh -O > ~/update.sh && bash ~/update.sh ~/${file.split("/").pop()}`);
}

async function vps() {
  if (spawnSync("docker", ["version"], { stdio: "ignore" }).status !== 0) stop("Docker is not running on this computer. Coolify can also build the images itself from the repository: see docs/RELEASE-VPS.md.");
  writeFileSync(join(ROOT, "saas/RELEASE.json"), JSON.stringify(release, null, 2) + "\n");
  const name = opt("--image") ?? "shark-shorts-studio";
  try {
    for (const part of ["web", "renderer"]) {
      await all([step(`image ${name}-${part}:${version}`, "docker", ["build", "-f", "saas/docker/Dockerfile", "--target", part, "--build-arg", `SAAS_URL=${url}`, "-t", `${name}-${part}:${version}`, "-t", `${name}-${part}:latest`, "."])]);
    }
    if (!packOnly) await all([step("the images work together", "bash", ["saas/docker/test.sh"], ROOT, { IMAGE: name, TAG: version })]);
    if (args.includes("--push")) {
      const pushLatest = !/-/.test(version) && !args.includes("--no-latest");
      for (const part of ["web", "renderer"]) {
        await all([step(`push ${part}:${version}`, "docker", ["push", `${name}-${part}:${version}`])]);
        if (pushLatest) await all([step(`push ${part}:latest`, "docker", ["push", `${name}-${part}:latest`])]);
      }
    }
  } finally { rmSync(join(ROOT, "saas/RELEASE.json"), { force: true }); }
  console.log(`\n✓ ${name}-web:${version} and ${name}-renderer:${version}${args.includes("--push") ? " (pushed)" : ""}`);
}
