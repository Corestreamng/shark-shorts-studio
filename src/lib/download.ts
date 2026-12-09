/**
 * One verified downloader for everything the app fetches (voice models, voices, tools).
 * Resumes interrupted downloads, checks sha256 / md5 / exact size when given, retries transient errors,
 * and never re-fetches a file that is already complete and verified.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export interface Check { sha256?: string; md5?: string; size?: number }

export function hashFile(file: string, algo: "sha256" | "md5" = "sha256"): Promise<string> {
  return new Promise((res, rej) => {
    const h = createHash(algo);
    createReadStream(file).on("data", d => h.update(d)).on("end", () => res(h.digest("hex"))).on("error", rej);
  });
}

/** True when the file exists and matches every check that was given. */
export async function verified(file: string, c: Check = {}): Promise<boolean> {
  if (!existsSync(file)) return false;
  if (c.size !== undefined && statSync(file).size !== c.size) return false;
  if (c.sha256 && await hashFile(file, "sha256") !== c.sha256) return false;
  if (c.md5 && await hashFile(file, "md5") !== c.md5) return false;
  return true;
}

export async function download(url: string, dest: string, check: Check | string = {}, label = dest, log: (s: string) => void = s => console.log(s)): Promise<void> {
  const c: Check = typeof check === "string" ? { sha256: check } : check;
  if (await verified(dest, c)) return;
  mkdirSync(dirname(dest), { recursive: true });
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
        body.on("data", (b: Buffer) => {
          got += b.length;
          const pct = total ? Math.floor((got / total) * 20) : -1;
          if (pct !== shown && total > 5e6) { shown = pct; log(`    ${label}: ${(got / 1048576).toFixed(0)}/${(total / 1048576).toFixed(0)} MB`); }
        });
        await pipeline(body, createWriteStream(part, { flags: append ? "a" : "w" }));
      }
      if (c.size !== undefined && statSync(part).size !== c.size) { rmSync(part, { force: true }); throw new Error("size mismatch (file deleted, retrying)"); }
      if (c.sha256 && await hashFile(part, "sha256") !== c.sha256) { rmSync(part, { force: true }); throw new Error("checksum mismatch (file deleted, retrying)"); }
      if (c.md5 && await hashFile(part, "md5") !== c.md5) { rmSync(part, { force: true }); throw new Error("checksum mismatch (file deleted, retrying)"); }
      renameSync(part, dest);
      return;
    } catch (e: any) {
      if (e.final || attempt >= 4) throw new Error(`could not download ${label}: ${e.message}`);
      log(`  ! ${label}: ${e.message}; retrying (${attempt}/3)…`);
      await new Promise(r => setTimeout(r, 3000 * attempt));
    }
  }
}
