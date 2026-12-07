import type { Script } from "../types.ts";

const MOTIONS = ["push-in", "pull-out", "pan-left", "pan-right", "rise", "static"];

/** Hard structural validation. Throws with a list of every problem. */
export function validateScript(s: any): Script {
  const errs: string[] = [];
  const str = (v: unknown, name: string) => { if (typeof v !== "string" || !v.trim()) errs.push(`${name} must be a non-empty string`); };
  str(s?.title, "title"); str(s?.hook, "hook"); str(s?.cta, "cta");
  if (!["howto", "animated-story", "mythic"].includes(s?.format)) errs.push("format invalid");
  if (!Array.isArray(s?.scenes) || s.scenes.length < 3) errs.push("scenes must have >= 3 entries");
  const ids = new Set<string>();
  (s?.scenes ?? []).forEach((sc: any, i: number) => {
    str(sc?.id, `scenes[${i}].id`); str(sc?.narration, `scenes[${i}].narration`); str(sc?.visual?.prompt, `scenes[${i}].visual.prompt`);
    if (ids.has(sc?.id)) errs.push(`duplicate scene id ${sc?.id}`); ids.add(sc?.id);
    if (sc?.visual?.motion && !MOTIONS.includes(sc.visual.motion)) errs.push(`scenes[${i}].visual.motion invalid`);
  });
  const lockIds = new Set<string>();
  (s?.locks ?? []).forEach((l: any, i: number) => {
    if (typeof l?.id !== "string" || !/^[a-z0-9_-]{1,24}$/i.test(l.id)) errs.push(`locks[${i}].id must be letters/digits/-/_`);
    else if (lockIds.has(l.id)) errs.push(`duplicate lock id ${l.id}`); else lockIds.add(l.id);
    str(l?.label, `locks[${i}].label`); str(l?.phrase, `locks[${i}].phrase`);
  });
  (s?.scenes ?? []).forEach((sc: any, i: number) => {
    for (const u of sc?.visual?.uses ?? []) if (!lockIds.has(u)) errs.push(`scenes[${i}].visual.uses references unknown lock "${u}"`);
  });
  if (errs.length) throw new Error("Invalid script.json:\n - " + errs.join("\n - "));
  return s as Script;
}

export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(raw);
}
