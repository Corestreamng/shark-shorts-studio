/** The docs, the example settings files and the version must match the code. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const under = (dir: string, end: RegExp) => (readdirSync(join(ROOT, dir), { recursive: true }) as string[]).filter(f => end.test(f)).map(f => join(dir, f));
const names = (text: string, re: RegExp) => new Set([...text.matchAll(re)].map(m => m[1]));
const example = (f: string) => names(read(f), /^#?([A-Z][A-Z0-9_]+)=/gm);
const guides = ["README.md", "AGENTS.md", "saas/README.md", ...readdirSync(join(ROOT, "docs")).filter(f => f.endsWith(".md")).map(f => `docs/${f}`)];

test("one version everywhere", () => {
  const v = JSON.parse(read("package.json")).version as string;
  const lock = JSON.parse(read("package-lock.json"));
  const [a, b, c] = v.split(".").map(Number);
  assert.deepEqual([lock.version, lock.packages[""].version], [v, v], "package-lock.json");
  assert.equal(read("app/pubspec.yaml").match(/^version: (\S+)/m)?.[1], `${v}+${a * 10000 + b * 100 + c}`, "npm run set-version writes this");
  assert.equal(read("app/lib/version.dart").match(/appVersion = '([^']+)'/)?.[1], v);
});

test("every studio setting is in .env.example", () => {
  // From the system, set by the program for itself, or old names that still work.
  const internal = new Set(("CI PATH HOME APPDATA LOCALAPPDATA PROGRAMFILES XDG_DATA_HOME CHROME_PATH CHROME_BIN GOOGLE_API_KEY SHORTS_STUDIO_DATA SHORTS_STUDIO_REPO "
    + "SHARK_SHORTS_STUDIO_HOME SHARK_SHORTS_STUDIO_RUNTIME SHARK_SHORTS_STUDIO_CLI STUDIO_IN_CONTAINER STUDIO_SOCKET STUDIO_USAGE_FILE STUDIO_WEB_PROXY STUDIO_WATERMARK STUDIO_MAX_SECONDS "
    + "GEMINI_BASE_URL ANTHROPIC_BASE_URL PRODUCER_ENABLE_STREAMING_ENCODE").split(" "));
  const code = under("src", /\.ts$/).filter(f => !/[\\/]saas[\\/]/.test(f)).map(read).join("\n");
  const used = names(code, /process\.env\.([A-Z][A-Z0-9_]+)/g), have = example(".env.example");
  assert.deepEqual([...used].filter(v => !have.has(v) && !internal.has(v)), [], "in the code, not in .env.example");
  assert.deepEqual([...have].filter(v => !code.includes(v)), [], "in .env.example, not in the code");
});

test("every service setting is in its example file", () => {
  // Addresses of other services, changed only by tests.
  const internal = new Set("AI_UPSTREAM APPLE_API APPLE_SANDBOX_API GOOGLE_PLAY_API GOOGLE_TOKEN_URL PAYSTACK_API SERVER_".split(" "));
  const php = [...under("saas/src", /\.php$/), ...under("saas/bin", /\.php$/)].map(read).join("\n");
  const have = example("saas/.env.example");
  assert.deepEqual([...names(php, /Env::(?:get|int)\('([A-Z][A-Z0-9_]+)'/g)].filter(v => !have.has(v) && !internal.has(v)), [], "saas/.env.example");
  const docker = example("saas/docker/.env.example");
  const compose = names(read("saas/docker/compose.yml"), /(?<!\$)\$\{([A-Z][A-Z0-9_]*)/g);
  assert.deepEqual([...compose].filter(v => !docker.has(v)), [], "saas/docker/.env.example");
  assert.deepEqual([...docker].filter(v => !compose.has(v)), [], "in saas/docker/.env.example, but compose.yml ignores it");
});

test("no value sits beside a comment in an example file", () => {
  for (const f of [".env.example", "saas/.env.example", "saas/docker/.env.example"]) {
    assert.deepEqual(read(f).split(/\r?\n/).filter(l => /^#?[A-Z][A-Z0-9_]+=.*\s#/.test(l)), [], f);
  }
});

test("links and commands in the guides exist", () => {
  const scripts = JSON.parse(read("package.json")).scripts;
  const bad: string[] = [];
  for (const g of guides) {
    const text = read(g);
    for (const [, to] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) if (!/^[a-z]+:/.test(to) && !existsSync(join(ROOT, dirname(g), to))) bad.push(`${g}: ${to}`);
    for (const [, cmd] of text.matchAll(/npm run ([a-z][a-z:-]*)/g)) if (!scripts[cmd]) bad.push(`${g}: npm run ${cmd}`);
    for (const [, file] of text.matchAll(/(?:node|bash) ((?:scripts|saas)\/[\w./-]+\.(?:ts|sh))/g)) if (!existsSync(join(ROOT, file))) bad.push(`${g}: ${file}`);
  }
  assert.deepEqual(bad, []);
});

test("every guide is listed in docs/README.md", () => {
  const index = read("docs/README.md");
  assert.deepEqual(guides.filter(g => g.startsWith("docs/") && g !== "docs/README.md" && !index.includes(`(${g.slice(5)})`)), []);
});
