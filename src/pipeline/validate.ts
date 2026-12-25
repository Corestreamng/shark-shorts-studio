import { FORMAT_IDS, type Script } from "../types.ts";

const MOTIONS = ["push-in", "pull-out", "pan-left", "pan-right", "rise", "static"];

/** Coerce LLM array-or-string fields (`subjects`, `groundingDetails`) into clean string arrays. */
export function normalizeStringList(v: unknown): string[] | undefined {
  if (Array.isArray(v)) {
    const out = v.map(x => (typeof x === "string" ? x.trim() : "")).filter(Boolean);
    return out.length ? out : undefined;
  }
  if (typeof v === "string" && v.trim()) {
    const out = v.split(/\s*[;,]\s*/).map(x => x.trim()).filter(Boolean);
    return out.length ? out : undefined;
  }
  return undefined;
}

/** Hard structural validation. Throws with a list of every problem. */
export function validateScript(s: any): Script {
  const errs: string[] = [];
  const str = (v: unknown, name: string) => { if (typeof v !== "string" || !v.trim()) errs.push(`${name} must be a non-empty string`); };
  str(s?.title, "title"); str(s?.hook, "hook"); str(s?.cta, "cta");
  if (!FORMAT_IDS.includes(s?.format)) errs.push("format invalid");
  if (!Array.isArray(s?.scenes) || s.scenes.length < 3) errs.push("scenes must have >= 3 entries");
  // Dialogue: narration is derived from the lines, so timing/captions always match what is spoken.
  const castIds = new Set<string>();
  (s?.cast ?? []).forEach((c: any, i: number) => {
    if (typeof c?.id !== "string" || !/^[a-z0-9_-]{1,24}$/i.test(c.id)) errs.push(`cast[${i}].id must be letters/digits/-/_`);
    else if (castIds.has(c.id)) errs.push(`duplicate cast id ${c.id}`); else castIds.add(c.id);
    str(c?.name, `cast[${i}].name`);
    if (!["female", "male", "narrator"].includes(c?.voice)) errs.push(`cast[${i}].voice must be female, male or narrator`);
    for (const opt of ["kokoroVoice", "piperModel", "elevenlabsVoiceId"] as const) {
      if (c?.[opt] !== undefined && c?.[opt] !== null && (typeof c[opt] !== "string" || c[opt].length > 200)) errs.push(`cast[${i}].${opt} invalid`);
    }
  });
  (s?.scenes ?? []).forEach((sc: any, i: number) => {
    if (!Array.isArray(sc?.lines)) return;
    sc.lines.forEach((l: any, j: number) => {
      str(l?.text, `scenes[${i}].lines[${j}].text`);
      if (l?.speaker !== "narrator" && !castIds.has(l?.speaker)) errs.push(`scenes[${i}].lines[${j}].speaker "${l?.speaker}" is not in cast`);
    });
    if (sc.lines.length && sc.lines.every((l: any) => typeof l?.text === "string")) sc.narration = sc.lines.map((l: any) => l.text.trim()).join(" ");
  });
  const ids = new Set<string>();
  (s?.scenes ?? []).forEach((sc: any, i: number) => {
    str(sc?.id, `scenes[${i}].id`); str(sc?.narration, `scenes[${i}].narration`); str(sc?.visual?.prompt, `scenes[${i}].visual.prompt`);
    if (ids.has(sc?.id)) errs.push(`duplicate scene id ${sc?.id}`); ids.add(sc?.id);
    if (sc?.visual?.motion && !MOTIONS.includes(sc.visual.motion)) errs.push(`scenes[${i}].visual.motion invalid`);
    if (sc?.visual && "subjects" in sc.visual) {
      const norm = normalizeStringList(sc.visual.subjects);
      if (norm) sc.visual.subjects = norm; else delete sc.visual.subjects;
    }
    if (sc?.visual && "groundingDetails" in sc.visual) {
      const norm = normalizeStringList(sc.visual.groundingDetails);
      if (norm) sc.visual.groundingDetails = norm; else delete sc.visual.groundingDetails;
    }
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
