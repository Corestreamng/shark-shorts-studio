import { completeJson } from "../providers/llm.ts";
import { reviseSystemPrompt } from "../pipeline/prompts.ts";
import { validateScript } from "../pipeline/validate.ts";
import { diffScripts, type Change } from "./history.ts";
import type { Project } from "../project.ts";
import type { Script } from "../types.ts";

export interface ReviseRequest {
  instruction: string;
  /** Scene ids the edit may touch. Empty/omitted = the whole script. */
  scenes?: string[];
  /** When scoped to scenes, also allow title/hook/cta/styleBible to change. */
  allowGlobal?: boolean;
}
export interface Proposal { proposal: Script; changes: Change[]; provider: string; repaired: boolean; warnings: string[]; reverted: string[] }

/** A scoped edit keeps out-of-scope scenes as they were, so a lock or cast member they still use must survive too. */
function keepReferenced(out: Script, current: Script, warnings: string[]) {
  const used = new Set(out.scenes.flatMap(s => s.visual.uses ?? []));
  for (const l of current.locks ?? []) if (used.has(l.id) && !out.locks?.some(x => x.id === l.id)) {
    (out.locks ??= []).push(l);
    warnings.push(`Kept the "${l.label}" lock because another scene still uses it.`);
  }
  const speakers = new Set(out.scenes.flatMap(s => (s.lines ?? []).map(x => x.speaker)));
  for (const c of current.cast ?? []) if (speakers.has(c.id) && !out.cast?.some(x => x.id === c.id)) {
    (out.cast ??= []).push(c);
    warnings.push(`Kept ${c.name} in the cast because another scene still uses that voice.`);
  }
}

/**
 * Ask the LLM for an edit and return a *proposal* — nothing is written. Anything the model changed outside the
 * requested scope is mechanically reverted, so a scoped edit can never touch other scenes.
 */
export async function reviseScript(pr: Project, current: Script, req: ReviseRequest): Promise<Proposal> {
  const scope = new Set(req.scenes ?? []);
  const scoped = scope.size > 0;
  for (const id of scope) if (!current.scenes.some(s => s.id === id)) throw new Error(`Unknown scene "${id}"`);
  const user = [
    `CURRENT SCRIPT:\n${JSON.stringify(current, null, 2)}`,
    `INSTRUCTION: ${req.instruction}`,
    scoped ? `SCOPE: you may change ONLY scene(s) ${[...scope].join(", ")}${req.allowGlobal ? " and the title/hook/cta/styleBible" : ""}. Everything else must stay identical.` : "SCOPE: the whole script.",
    "Return the complete edited script as JSON only.",
  ].join("\n\n");

  const { value, provider, repaired } = await completeJson(pr.config.providers.llm,
    { system: reviseSystemPrompt(pr.format, pr), user, mock: () => current }, validateScript);

  let out: Script = JSON.parse(JSON.stringify(value));
  const reverted: string[] = [];
  if (scoped) {
    const orig = new Map(current.scenes.map(s => [s.id, s]));
    out.scenes = current.scenes.map(os => {
      const edited = out.scenes.find(s => s.id === os.id);
      if (scope.has(os.id) && edited) return edited;
      if (edited && JSON.stringify(edited) !== JSON.stringify(os)) reverted.push(`scene ${os.id}`);
      return orig.get(os.id)!;
    });
    if (out.scenes.length !== current.scenes.length) throw new Error("Scoped edit may not add or remove scenes.");
    if (!req.allowGlobal) {
      for (const f of ["title", "hook", "cta", "styleBible"] as const)
        if ((out[f] ?? null) !== (current[f] ?? null)) { reverted.push(f); (out as any)[f] = current[f]; }
    }
  }
  out.format = current.format;
  const warnings: string[] = [];
  if (scoped) keepReferenced(out, current, warnings);
  const open = out.hook.toLowerCase().replace(/[.!?]$/, "").slice(0, 12);
  if (!out.scenes[0].narration.toLowerCase().startsWith(open)) warnings.push("Scene 1 no longer opens with the hook.");
  return { proposal: out, changes: diffScripts(current, out), provider, repaired, warnings, reverted };
}
