/** The user's comments on each scene's picture ("make the sky darker"). Kept beside the project, applied on redraw. */
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { readJson, writeJson } from "../lib/util.ts";
import type { Project } from "../project.ts";

export interface PictureNote { id: string; at: string; text: string; done?: boolean }
type All = Record<string, PictureNote[]>;

const file = (pr: Project) => pr.p("picture-notes.json");
const all = (pr: Project): All => (existsSync(file(pr)) ? readJson<All>(file(pr)) : {});

export const notesFor = (pr: Project, sceneId: string): PictureNote[] => all(pr)[sceneId] ?? [];

function save(pr: Project, sceneId: string, notes: PictureNote[]) {
  writeJson(file(pr), { ...all(pr), [sceneId]: notes });
}

export function addNote(pr: Project, sceneId: string, text: string): PictureNote {
  const t = text.trim().slice(0, 600);
  if (!t) throw new Error("Write what should change first.");
  const note = { id: randomBytes(4).toString("hex"), at: new Date().toISOString(), text: t };
  save(pr, sceneId, [...notesFor(pr, sceneId), note]);
  return note;
}

export function setNoteDone(pr: Project, sceneId: string, id: string, done: boolean) {
  save(pr, sceneId, notesFor(pr, sceneId).map(n => (n.id === id ? { ...n, done } : n)));
}

export function deleteNote(pr: Project, sceneId: string, id: string) {
  save(pr, sceneId, notesFor(pr, sceneId).filter(n => n.id !== id));
}

/** Open comments, ready to hand to a drawing AI. */
export function changeList(pr: Project, sceneId: string): { ids: string[]; items: string[] } {
  const open = notesFor(pr, sceneId).filter(n => !n.done);
  return { ids: open.map(n => n.id), items: open.map(n => `the video's maker asks: ${n.text}`) };
}

export function markNotesDone(pr: Project, sceneId: string, ids: string[]) {
  if (ids.length) save(pr, sceneId, notesFor(pr, sceneId).map(n => (ids.includes(n.id) ? { ...n, done: true } : n)));
}

export const withChanges = (prompt: string, items: string[]) =>
  items.length ? `${prompt}\n\nCHANGES REQUESTED (apply every one):\n${items.map(i => `- ${i}`).join("\n")}` : prompt;
