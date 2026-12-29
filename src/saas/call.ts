/**
 * One API request to the engine, for the SaaS backend (saas/): `node src/saas/call.ts request.json`.
 * The server listens on a private socket, answers this single request into files, and exits.
 */
import { createWriteStream, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const r = JSON.parse(readFileSync(process.argv[2], "utf8")) as { method: string; path: string; type: string; in: string; out: string; meta: string };
const socketPath = join(tmpdir(), `sh-${process.pid}-${randomBytes(4).toString("hex")}.sock`);
const token = randomBytes(24).toString("base64url");
process.env.STUDIO_SOCKET = socketPath;
process.env.STUDIO_TOKEN = token;
const done = (code: number) => { try { unlinkSync(socketPath); } catch { /* never created */ } process.exit(code); };
// Never linger as a zombie process on shared hosting if a request stalls or the caller exits.
setTimeout(() => { console.error(`call.ts timed out: ${r.method} ${r.path}`); done(1); }, 90_000).unref();

await import("../server.ts");

const body = readFileSync(r.in);
function send(tries: number) {
  const req = request({ socketPath, method: r.method, path: r.path, headers: { authorization: `Bearer ${token}`, "content-length": body.length, ...(r.type ? { "content-type": r.type } : {}) } }, res => {
    const out = createWriteStream(r.out);
    out.on("error", e => { console.error(e); done(1); });
    res.on("error", e => { console.error(e); done(1); });
    res.pipe(out);
    out.on("finish", () => { writeFileSync(r.meta, JSON.stringify({ status: res.statusCode, headers: res.headers })); done(0); });
  });
  req.on("error", (e: NodeJS.ErrnoException) => {
    if (tries > 0 && (e.code === "ENOENT" || e.code === "ECONNREFUSED")) return void setTimeout(() => send(tries - 1), 10);
    console.error(e); done(1);
  });
  req.end(body);
}
send(300);
