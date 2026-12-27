/**
 * Expiring links for media. A <video>, <img> or browser download cannot send an Authorization header,
 * so its URL carries a signature instead of the studio token: good for one path, for reading only,
 * until it expires. A leaked link exposes one file for a few hours, not the studio.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const LINK_MAX_MS = 24 * 3600_000;

const mac = (token: string, path: string, exp: string) => createHmac("sha256", token).update(`${path}\n${exp}`).digest("base64url");

/** `exp` is in seconds. The app signs the same way (app/lib/api.dart). */
export const signPath = (token: string, path: string, exp: number) => `${exp}.${mac(token, path, String(exp))}`;

export function validSignature(token: string, path: string, value: string | null, now = Date.now()): boolean {
  const [exp, sig] = (value ?? "").split(".");
  if (!sig || !/^\d{1,12}$/.test(exp)) return false;
  const left = Number(exp) * 1000 - now;
  if (left <= 0 || left > LINK_MAX_MS) return false;
  const a = Buffer.from(sig), b = Buffer.from(mac(token, path, exp));
  return a.length === b.length && timingSafeEqual(a, b);
}
