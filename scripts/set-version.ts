/**
 * npm run set-version -- 0.5.0
 * Writes one version everywhere it is kept. The number after "+" is the build number the Play Store needs to go up.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const v = process.argv[2] ?? "";
const m = v.match(/^(\d+)\.(\d{1,2})\.(\d{1,2})$/);
if (!m) { console.error("Say which version, for example: npm run set-version -- 0.5.0"); process.exit(1); }
const build = Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]); // the same sum as .github/workflows/release.yml

const edits: [string, RegExp, string][] = [
  ["package.json", /("version": ")[^"]+/, `$1${v}`],
  ["package-lock.json", /("version": ")[^"]+("[\s\S]*?"packages": \{\s*"": \{[\s\S]*?"version": ")[^"]+/, `$1${v}$2${v}`],
  ["app/pubspec.yaml", /^version: .*$/m, `version: ${v}+${build}`],
  ["app/lib/version.dart", /(appVersion = ')[^']+/, `$1${v}`],
];
// Check all before writing any.
const next = edits.map(([f, find, put]) => {
  const old = readFileSync(join(ROOT, f), "utf8");
  if (!find.test(old)) { console.error(`${f}: no version found`); process.exit(1); }
  return [f, old.replace(find, put)] as const;
});
for (const [f, text] of next) { writeFileSync(join(ROOT, f), text); console.log(`  ${f}`); }
console.log(`Version ${v} (build ${build}). Commit it, then release.`);
