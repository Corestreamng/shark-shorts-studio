import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** JSON with sorted keys so equal data always hashes equal. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object).sort().filter(k => (v as any)[k] !== undefined).map(k => `${JSON.stringify(k)}:${stable((v as any)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
export const hashOf = (v: unknown) => sha(stable(v));
export const fileHash = (p: string) => (existsSync(p) ? sha(readFileSync(p)) : "missing");
