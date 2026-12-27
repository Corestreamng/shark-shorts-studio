/** Everything a creator can take away from a project: the videos, sound, captions, words and pictures. */
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname } from "node:path";
import { crc32 } from "node:zlib";
import type { Project } from "../project.ts";
import { assetFile, readScript } from "./graph.ts";
import { previewPath } from "./pictures.ts";
import { slugify } from "../lib/util.ts";

export interface Download { key: string; label: string; name: string; group: "video" | "sound" | "words" | "pictures"; path?: string; data?: Buffer }

const fileStem = (pr: Project) => slugify(readScript(pr)?.title ?? "") || pr.slug;

function scriptText(pr: Project): Buffer | null {
  const s = readScript(pr);
  if (!s) return null;
  const lines = [s.title, "", ...s.scenes.flatMap((sc, i) => [`Scene ${i + 1}`, sc.narration, ""])];
  return Buffer.from(lines.join("\n"), "utf8");
}

export function listDownloads(pr: Project): Download[] {
  const stem = fileStem(pr), out: Download[] = [];
  const file = (key: string, label: string, group: Download["group"], path: string, name: string) => { if (existsSync(path)) out.push({ key, label, group, path, name }); };
  file("video", "Video", "video", pr.p("out", `${pr.slug}.mp4`), `${stem}.mp4`);
  file("silent", "Video without sound", "video", pr.p("out", `${pr.slug}.silent.mp4`), `${stem}-no-sound.mp4`);
  file("audio", "Sound only", "sound", pr.p("out", `${pr.slug}.audio.m4a`), `${stem}-sound.m4a`);
  file("narration", "Narration", "sound", pr.p("audio", "mix.m4a"), `${stem}-narration.m4a`);
  file("captions", "Captions (.srt)", "words", pr.p("out", `${pr.slug}.srt`), `${stem}.srt`);
  const text = scriptText(pr);
  if (text) out.push({ key: "script", label: "Script", group: "words", name: `${stem}-script.txt`, data: text });
  file("post", "Post text", "words", pr.p("out", "publish.md"), `${stem}-post.md`);
  const scenes = readScript(pr)?.scenes ?? [];
  const cover = scenes.map(sc => previewPath(pr, sc.id)).find(Boolean);
  if (cover) file("cover", "Cover picture", "pictures", cover, `${stem}-cover${extname(cover)}`);
  return out;
}

export const downloadSize = (d: Download) => d.data?.length ?? statSync(d.path!).size;

/** The listed downloads plus each scene's picture and voice, as one .zip. */
export function bundleEntries(pr: Project): { name: string; data: () => Buffer }[] {
  const entries = listDownloads(pr).map(d => ({ name: d.name, data: () => d.data ?? readFileSync(d.path!) }));
  for (const [i, sc] of (readScript(pr)?.scenes ?? []).entries()) {
    const n = String(i + 1).padStart(2, "0");
    const picture = assetFile(pr, sc.id) ?? previewPath(pr, sc.id);
    if (picture) entries.push({ name: `pictures/scene-${n}${extname(picture)}`, data: () => readFileSync(picture) });
    const voice = pr.p("audio", `${sc.id}.wav`);
    if (existsSync(voice)) entries.push({ name: `voice/scene-${n}.wav`, data: () => readFileSync(voice) });
  }
  return entries;
}

export const bundleName = (pr: Project) => `${fileStem(pr)}.zip`;

/** A zip without compression (media is compressed already), written one file at a time. */
export function writeZip(entries: { name: string; data: () => Buffer }[], write: (chunk: Buffer) => void): void {
  const central: Buffer[] = [];
  let offset = 0;
  const emit = (b: Buffer) => { write(b); offset += b.length; };
  for (const e of entries) {
    const data = e.data(), name = Buffer.from(e.name, "utf8"), crc = crc32(data), at = offset;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    emit(local); emit(name); emit(data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    central.push(Buffer.concat([c, name]));
  }
  const start = offset, size = central.reduce((n, b) => n + b.length, 0);
  for (const b of central) emit(b);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(start, 16);
  emit(end);
}
