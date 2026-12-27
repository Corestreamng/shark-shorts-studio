/**
 * The renderer as its own machine or container: asks the website for one job at a time, runs the engine on that
 * project's files, sends back what changed. The other half is saas/src/Remote.php.
 *
 *   STUDIO_URL=http://web WORKER_KEY=... node src/saas/worker.ts
 *
 * The engine runs AI-written code, so it is treated as hostile: it gets another user account (ENGINE_UID), a fresh
 * folder, a password that dies with the job, and never the WORKER_KEY. In Docker it also has no internet.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { chmodSync, chownSync, existsSync, lstatSync, mkdirSync, openAsBlob, readFileSync, readdirSync, rmSync } from "node:fs";
import { hostname } from "node:os";
import { join, relative } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const env = (k: string, d = "") => process.env[k]?.trim() || d;
const URL_BASE = env("STUDIO_URL").replace(/\/$/, "");
const KEY = env("WORKER_KEY");
const NAME = env("WORKER_NAME", hostname());
const WORK = env("WORK_DIR", "/work");
const UID = Number(env("ENGINE_UID", "0"));
const DATA = env("SHARK_SHORTS_STUDIO_DATA", "/opt/studio-data");
const EXPLAINER = env("EXPLAINER_ROOT", "/opt/explainer-video");
const ONCE = process.argv.includes("--once"); // tests: stop when the queue is empty
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const say = (s: string) => console.log(`${new Date().toISOString()} ${s}`);

interface Job { id: number; token: string; command: { slug: string; stage: string }; env: Record<string, string>; keyNames: string[]; minutes: number }

async function claim(): Promise<Job | null> {
  const body = JSON.stringify({ name: NAME, nonce: randomUUID() }); // two requests in one second must not look like a repeat
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", KEY).update(`${t}\nPOST /worker/claim\n${body}`).digest("hex");
  const r = await fetch(`${URL_BASE}/worker/claim`, { method: "POST", body, headers: { "content-type": "application/json", "x-worker-signature": `${t}.${sig}` }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`the website answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return ((await r.json()) as { job: Job | null }).job;
}

async function call(job: Job, path: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(`${URL_BASE}/worker/jobs/${job.id}/${path}`, { signal: AbortSignal.timeout(600_000), ...init, headers: { authorization: `Bearer ${job.token}`, ...(init.headers as Record<string, string> ?? {}) } });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}
const post = (job: Job, path: string, body: unknown) => call(job, path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

/** Size and time of every file, without following links. */
function snapshot(dir: string, base = dir, out = new Map<string, string>()): Map<string, string> {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const s = lstatSync(p);
    if (s.isDirectory()) snapshot(p, base, out);
    else if (s.isFile()) out.set(relative(base, p), `${s.size}:${s.mtimeMs}`);
  }
  return out;
}

function own(dir: string) {
  if (!UID) return;
  chownSync(dir, UID, UID);
  spawnSync("chown", ["-R", "-h", `${UID}:${UID}`, dir]);
}

/** Nothing one customer's job started or left behind may be there for the next one. */
function wipe(home: string) {
  if (UID) spawnSync("pkill", ["-9", "-U", String(UID)]);
  rmSync(home, { recursive: true, force: true });
  const stage = join(EXPLAINER, ".shark");
  if (UID) {
    mkdirSync(stage, { recursive: true });
    for (const n of readdirSync(stage)) rmSync(join(stage, n), { recursive: true, force: true }); // the folder itself may be a mount
    own(stage);
    spawnSync("find", ["/tmp", "/dev/shm", "-mindepth", "1", "-uid", String(UID), "-delete"]);
  }
}

async function run(job: Job) {
  const { slug, stage } = job.command;
  const home = join(WORK, `job-${job.id}`);
  const project = join(home, "projects", slug);
  const usage = join(home, "usage.jsonl");
  const started = Date.now();
  let lines: string[] = [];
  let code = 1;
  let stopped: string | undefined;
  wipe(home);
  mkdirSync(join(home, "tmp"), { recursive: true });
  chmodSync(home, 0o700);
  try {
    const files = await call(job, "files");
    const untar = spawn("tar", ["-xf", "-", "-C", home, "--no-same-owner"], { stdio: ["pipe", "ignore", "inherit"] });
    const untarred = new Promise<number | null>(r => untar.on("close", r));
    Readable.fromWeb(files.body as any).pipe(untar.stdin);
    if (await untarred !== 0) throw new Error("the project files did not arrive whole");
    own(home);
    const before = snapshot(project);

    const ai = `${URL_BASE}/worker/ai/${job.id}`;
    const engineEnv: Record<string, string> = {
      PATH: env("PATH", "/usr/local/bin:/usr/bin:/bin"), HOME: home, LANG: "C.UTF-8", TMPDIR: join(home, "tmp"), UV_THREADPOOL_SIZE: "4",
      SHARK_SHORTS_STUDIO_HOME: home, SHARK_SHORTS_STUDIO_DATA: DATA, EXPLAINER_ROOT: EXPLAINER, HYPERFRAMES_NO_TELEMETRY: "1",
      HYPERFRAMES_CACHE_DIR: join(home, "cache"), // the data folder is read-only in the container, and nothing may pass from one customer to the next
      STUDIO_RENDER_WORKERS: env("RENDER_WORKERS", "2"), STUDIO_RENDER_ON_DISK: env("RENDER_ON_DISK", "0"), STUDIO_USAGE_FILE: usage,
      ...(env("CHROME_PATH") ? { HYPERFRAMES_BROWSER_PATH: env("CHROME_PATH"), CHROME_BIN: env("CHROME_PATH") } : {}),
      STUDIO_LLM: "mock", ...job.env,
      GEMINI_BASE_URL: ai, ANTHROPIC_BASE_URL: ai, OPENAI_BASE_URL: `${ai}/v1`, STUDIO_WEB_PROXY: `${URL_BASE}/worker/web/${job.id}.${job.token}?url=`,
      ...Object.fromEntries(job.keyNames.map(k => [k, job.token])),
    };
    const p = spawn(process.execPath, [join(ROOT, "src", "job.ts"), JSON.stringify(job.command)], { cwd: home, env: engineEnv, detached: true, stdio: ["ignore", "pipe", "pipe"], ...(UID ? { uid: UID, gid: UID } : {}) });
    const secrets = [job.token];
    let rest = "";
    const take = (d: Buffer) => {
      const parts = (rest + d).split("\n");
      rest = parts.pop()!.slice(-4000);
      for (const l of parts) {
        const s = secrets.reduce((a, x) => a.replaceAll(x, "***"), l.trim().replaceAll(`${home}/`, "").replaceAll(`${ROOT}/`, ""));
        if (s) lines.push(s.slice(0, 500));
      }
      lines = lines.slice(-400);
    };
    p.stdout.on("data", take);
    p.stderr.on("data", take);
    let ended = false;
    const exit = new Promise<number>(r => { p.on("error", e => { lines.push(`✗ ${e.message}`); ended = true; r(1); }); p.on("close", c => { ended = true; r(c ?? 1); }); });
    const kill = () => { try { process.kill(-p.pid!, "SIGKILL"); } catch { /* already gone */ } };
    let lost = 0;
    const watch = (async () => {
      while (!ended) {
        await Promise.race([sleep(2000), exit]);
        if (ended) break;
        if (Date.now() - started > job.minutes * 60_000) { stopped = "time"; kill(); break; }
        try {
          const r = await (await post(job, "log", { lines })).json() as { cancel: boolean };
          lost = 0;
          if (r.cancel) { stopped = "user"; kill(); break; }
        } catch (e: any) {
          // The website restarting for an update is normal; five minutes of silence is not.
          if (/ 401 /.test(` ${e.message} `) || ++lost > 150) { stopped = "lost"; kill(); break; }
        }
      }
    })();
    code = await exit;
    await watch;
    if (UID) spawnSync("pkill", ["-9", "-U", String(UID)]); // before reading its folder as another user
    if (stopped === "lost") return;

    const after = snapshot(project);
    const changed = [...after].filter(([f, v]) => before.get(f) !== v).map(([f]) => `projects/${slug}/${f}`);
    const gone = [...before.keys()].filter(f => !after.has(f) && /^[\w][\w./ -]*$/.test(f)).slice(0, 300);
    if (changed.length || gone.length) {
      // Packed first and sent with its size: some servers and proxies stall on a large upload of unknown length.
      const pack = `${home}.tar`;
      try {
        const tar = spawnSync("tar", ["-cf", pack, "-C", home, "--no-recursion", "--null", "-T", "-"], { input: changed.join("\0"), encoding: "utf8" });
        if (tar.status !== 0) throw new Error(`packing the results: ${tar.stderr || tar.error?.message}`);
        for (let attempt = 1; ; attempt++) {
          try {
            await call(job, "files", { method: "PUT", body: await openAsBlob(pack), headers: { "content-type": "application/x-tar", "x-deleted": JSON.stringify(gone) } });
            break;
          } catch (e) {
            if (attempt >= 5) throw e;
            await sleep(attempt * 5000);
          }
        }
      } finally { rmSync(pack, { force: true }); }
    }
  } catch (e: any) {
    code = 1;
    lines.push(`✗ spawn failed: ${e?.message ?? e}`); // "spawn" makes the website call it our fault, not theirs
  } finally {
    const mock = job.env.STUDIO_LLM === "mock" && existsSync(usage) && lstatSync(usage).isFile() ? readFileSync(usage, "utf8").split("\n").filter(Boolean) : [];
    wipe(home);
    for (let attempt = 1; stopped !== "lost" && attempt <= 5; attempt++) {
      try { await post(job, "finish", { code, lines, stopped, usage: mock }); break; } catch (e: any) { say(`finish: ${e.message}`); await sleep(attempt * 3000); }
    }
    say(`job ${job.id} ${stage} ${stopped ?? `exit ${code}`} in ${Math.round((Date.now() - started) / 1000)}s`);
  }
}

if (!URL_BASE || KEY.length < 32) { console.error("Set STUDIO_URL and WORKER_KEY (32 characters or more)."); process.exit(1); }
let quit = false;
for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => { quit = true; say("stopping after the current job"); });
say(`renderer ${NAME} ready for ${URL_BASE}`);
while (!quit) {
  try {
    const job = await claim();
    if (job) { await run(job); continue; }
    if (ONCE) break;
    await sleep(2500 + Math.random() * 1000);
  } catch (e: any) {
    say(e.message);
    if (ONCE) process.exit(1);
    await sleep(10_000);
  }
}
