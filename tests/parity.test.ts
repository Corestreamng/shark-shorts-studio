/**
 * Drift guard: self-host and hosted (SaaS) share one engine and one app.
 * Every creative feature/setting must work identically in both unless explicitly listed
 * here as impossible on shared/hosted servers (local folders, CLIs, server keys, LAN).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

test("every project route in server.ts is exposed in Gateway.php or explicitly self-host-only", () => {
  const SELF_HOST_ONLY = new Set([
    "assets-folder", // reads arbitrary directories on the server's local disk; SaaS uses scene uploads instead
  ]);
  const server = read("src/server.ts");
  const gateway = read("saas/src/Gateway.php");
  const cases = [...new Set([...server.matchAll(/^\s*case "([a-z0-9-]+)":/gm)].map(m => m[1]))];
  assert.ok(cases.length >= 20, `expected >=20 project routes, found ${cases.length}`);
  const missing = cases.filter(c => !SELF_HOST_ONLY.has(c) && !gateway.includes(`'${c}'`));
  assert.deepEqual(missing, [], `project route(s) in server.ts missing from saas/src/Gateway.php: ${missing.join(", ")}`);
});

test("every creative settings section is allowed in SaaS Gateway.php while providers, watermark and video dims stay blocked", () => {
  const gateway = read("saas/src/Gateway.php");
  const putBlock = gateway.match(/elseif \(\$a === 'settings' && \$b === null && \$method === 'PUT'\) \{[\s\S]*?\n        \}/)?.[0] ?? "";
  assert.ok(putBlock.length > 0, "could not locate PUT /api/settings block in Gateway.php");
  for (const sec of ["newVideo", "presenter", "styleDefaults"]) {
    assert.ok(putBlock.includes(`'${sec}' => 1`), `Gateway.php must allow creative setting section "${sec}"`);
  }
  assert.ok(putBlock.includes("$out['channel'] = $ch;"), 'Gateway.php must allow safe channel fields (name/handle/niche)');
  assert.ok(!putBlock.includes("'watermark' => 1"), "Gateway.php must never let hosted customers toggle channel.watermark");
  assert.ok(putBlock.includes("$out['audio'] = $audio;"), 'Gateway.php must allow safe clamped audio fields');
  assert.ok(putBlock.includes("$out['voice'] = $voice;"), 'Gateway.php must allow safe creative fields inside "voice"');
  assert.ok(!putBlock.includes("'video' => 1"), "Gateway.php must never let hosted customers set server video width/height/fps");
  assert.ok(!putBlock.includes("'providers' => 1"), "Gateway.php must never let hosted customers set server providers");
  assert.ok(!putBlock.includes("'keys' => 1"), "Gateway.php must never let hosted customers overwrite server keys");
});

test("app isSaas checks stay confined to approved platform/billing/server boundaries", () => {
  const ALLOWED = new Set([
    "app/lib/main.dart", // hosted update screen + WelcomeScreen vs ConnectScreen
    "app/lib/state.dart", // session persistence, sync Simple/Pro to account, hosted error copy
    "app/lib/screens/home_screen.dart", // PlanStrip, key alert, announcement, AccountScreen vs SettingsScreen, LAN QR
    "app/lib/screens/create_short_page.dart", // plan maxSeconds cap, readFirst switch, local assetsDir folder picker
    "app/lib/screens/project_screen.dart", // Simple-mode hosted guide, support/error UX
    "app/lib/screens/step_guide.dart", // hosted Simple-mode guidance
    "app/lib/screens/guide_screen.dart", // hosted tips vs LAN/self-host instructions
    "app/lib/screens/steps/pictures_step.dart", // local _MediaFolderCard only
    "app/lib/screens/steps/publish_step.dart", // hosted "Report a problem" button (routes to admin support)
    "app/lib/screens/steps/script_step.dart", // raw LogPanel shown only on self-host; SaaS shows plain progress/errors
    "app/lib/screens/steps/video_step.dart", // raw LogPanel shown only on self-host; SaaS shows plain progress/errors
    "app/lib/screens/steps/voice_step.dart", // save target (newVideo vs providers.tts) and Choose voice destination
  ]);
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const ent of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${ent.name}`;
      if (ent.isDirectory()) walk(rel);
      else if (ent.name.endsWith(".dart") && !rel.startsWith("app/lib/saas/") && /\bisSaas\b/.test(read(rel))) found.add(rel);
    }
  };
  walk("app/lib");
  const unapproved = [...found].filter(f => !ALLOWED.has(f));
  assert.deepEqual(unapproved, [], `new isSaas branch outside approved files — keep self-host and SaaS identical or document why: ${unapproved.join(", ")}`);
});
