import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../lib/util.ts";
import type { FormatConfig, Script, StudioConfig } from "../types.ts";
import { cleanPace, paceOf } from "./pace.ts";
import type { ArtStyle, DramaStyle } from "../styles.ts";
import { dramaBrief } from "../styles.ts";

export interface Styles { style?: ArtStyle | null; dramaStyle?: DramaStyle | null; config?: StudioConfig }

/** Writer prompt: format rules + craft + the chosen art style (visual medium) + the drama style when one applies. */
export function systemPrompt(format: FormatConfig, st: Styles = {}) {
  const parts = [basePrompt(format, st.config ? paceOf(st.config, st.style?.delivery).wordsPerSecond : cleanPace(st.style?.delivery ?? undefined).wordsPerSecond)];
  if (st.style) parts.push(`ART STYLE: ${st.style.label}. ${st.style.blurb}\nWrite every visual.prompt so it can be drawn or shot in this medium (${st.style.imagePrompt}). Do not repeat the style words in each prompt; they are added automatically.`);
  if (st.style?.graphics === "code") parts.push(`DIAGRAM SCENES: every scene is an animated diagram drawn in code, not a photo. Write each visual.prompt as a precise DIAGRAM BRIEF: what is drawn (objects, axes, labels, an equation), what moves, and which spoken word triggers each reveal. One idea per scene. Scenes are short (1-2 sentences, 4-9 seconds) so the picture changes with the thought, and consecutive scenes should feel continuous (the same object carried forward, zoomed, re-labelled). Use onScreen for the single key value or term the diagram headlines (e.g. "≈ 470 ns", "space-time"). Structure the video like a great science explainer: a startling concrete claim, the common picture and why it is only an analogy, the real mechanism built step by step, the measurable consequence with real numbers, a mind-bending extreme case, and a closing line that reframes everything. Use 14-24 scenes.`);
  if (st.dramaStyle) parts.push(dramaBrief(st.dramaStyle));
  return parts.join("\n\n");
}

/** Word budget for a length target at a delivery rate (pauses included). */
export function wordBudget(seconds: [number, number], wps = 2.7): [number, number] {
  return [Math.round(seconds[0] * wps / 10) * 10, Math.round(seconds[1] * wps / 10) * 10];
}

function basePrompt(format: FormatConfig, wps: number) {
  const fmt = readFileSync(join(ROOT, "formats", format.id, "prompt.md"), "utf8");
  const schema = readFileSync(join(ROOT, "formats", "schema.md"), "utf8");
  const craft = readFileSync(join(ROOT, "formats", "craft.md"), "utf8");
  const [lo, hi] = wordBudget(format.targetSeconds, wps);
  return `${fmt}\n\n${craft}\n\nTarget length: ${format.targetSeconds[0]}-${format.targetSeconds[1]} seconds. The narration is delivered at ~${wps} words/second (pauses included), so write ${lo}-${hi} words of narration in total — stay inside that range.\n\n${schema}`;
}

export function reviseSystemPrompt(format: FormatConfig, st: Styles = {}) {
  return `${systemPrompt(format, st)}

You are now EDITING an existing script, not writing a new one.
- Apply ONLY the requested change. Keep every other word, scene id and field exactly as given.
- Keep scene ids and order unless the instruction explicitly adds/removes/reorders scenes.
- If you change scene 1's narration, keep the hook as its opening words (or update both together).
- Return the COMPLETE script as JSON, nothing else.`;
}

/** Offline deterministic script so the pipeline can be exercised without an LLM. Clearly marked [mock]. */
export function mockScript(topic: string, format: FormatConfig): Script {
  if (format.dialogue) return mockDrama(topic, format);
  const f0 = format.id, motions = format.motionPool;
  const f = f0 === "explainer" || f0 === "stickman-doc" ? "howto" : f0; // reuse the informational template
  const mk = (i: number, narration: string, prompt: string, onScreen?: string) => ({
    id: `s${i + 1}`, narration, onScreen, visual: { prompt, motion: motions[i % motions.length] as any },
  });
  const hook = f === "howto" ? `Stop doing ${topic} the hard way.` : f === "mythic" ? `Nobody spoke of ${topic} twice.` : `The day ${topic} went wrong.`;
  const scenes0 = f === "howto"
    ? [
      mk(0, `${hook} Here is the fast way, in three steps.`, `Close-up, clean desk, ${topic}`, "The fast way"),
      mk(1, "Step one: set up the one thing everyone skips, before you start.", "Top-down shot of a tidy workspace", "Step 1: Prep"),
      mk(2, "Step two: do the main action in a single pass, not five.", "Hands performing the main action, close-up", "Step 2: One pass"),
      mk(3, "Step three: check the result against a simple rule of thumb.", "Wide shot of finished result with a checkmark", "Step 3: Check"),
      mk(4, "That is the whole method. Now go compare it with your old way.", "Before/after split frame", "Try it"),
    ]
    : [
      mk(0, `${hook} It began at dusk.`, `Wide establishing shot, dusk, ${topic}`),
      mk(1, "A traveler arrived carrying a lantern that burned without oil.", "Low angle of a traveler with a glowing lantern"),
      mk(2, "The villagers watched in silence and did not ask where it came from.", "Medium shot of silent villagers"),
      mk(3, "By morning the lantern was gone, and so was the road behind her.", "Empty road dissolving into mist"),
      mk(4, "They say the light still waits for someone to ask the right question.", "Close-up of a distant light in fog"),
    ];
  const scenes = scenes0.map((sc: any, i: number) => (f !== "howto" && i >= 1 && i <= 3 ? { ...sc, visual: { ...sc.visual, uses: ["traveler"] } } : sc));
  return {
    title: `[mock] ${topic}`, format: f0, hook, scenes,
    cta: f === "howto" ? "Which step do you skip?" : "Would you have asked?",
    styleBible: f === "howto" ? undefined : "Soft painterly look, deep blues and amber light, wide lens, gentle film grain.",
    locks: f === "howto" ? undefined : [{ id: "traveler", label: "Traveler", phrase: "a tall traveler in a patched indigo cloak carrying a small glowing paper lantern" }],
    realisticAI: format.requiresAIDisclosure,
  };
}

/** The exact text sent to an image generator: style + each used lock phrase VERBATIM + the scene's own framing. */
export function buildImagePrompt(script: Script, sceneId: string, artStyle?: string): string {
  const sc = script.scenes.find(s => s.id === sceneId);
  if (!sc) throw new Error(`No scene ${sceneId}`);
  const locks = (sc.visual.uses ?? []).map(id => script.locks?.find(l => l.id === id)?.phrase).filter(Boolean) as string[];
  return [artStyle, script.styleBible, ...locks, sc.visual.prompt, "vertical 9:16 composition, no text, no watermark"].filter(Boolean).join(". ");
}

export function usedLockPhrases(script: Script, sceneId: string): string[] {
  const sc = script.scenes.find(s => s.id === sceneId);
  return (sc?.visual.uses ?? []).map(id => script.locks?.find(l => l.id === id)?.phrase ?? `?${id}`);
}

/** Offline two-hander drama episode with a cast, per-character locks and dialogue lines. */
function mockDrama(topic: string, format: FormatConfig): Script {
  const m = format.motionPool;
  const cast = [
    { id: "mira", name: "Mira", voice: "female" as const, look: "a woman in her late twenties, short black bob, red wool coat, silver earring in one ear" },
    { id: "jon", name: "Jon", voice: "male" as const, look: "a man in his thirties, grey suit with loosened tie, stubble, tired eyes" },
  ];
  const sc = (i: number, lines: { speaker: string; text: string }[], prompt: string, uses: string[]) =>
    ({ id: `s${i + 1}`, lines, narration: lines.map(l => l.text).join(" "), visual: { prompt, motion: m[i % m.length] as any, uses } });
  const scenes = [
    sc(0, [{ speaker: "mira", text: "You sold it. Without asking me." }, { speaker: "jon", text: "It was never yours to keep." }], `Close two-shot in a dim kitchen at night, ${topic}`, ["mira", "jon"]),
    sc(1, [{ speaker: "mira", text: "Then why is my name on the deed?" }], "Close-up of a folded deed on a table under a lamp", ["mira"]),
    sc(2, [{ speaker: "jon", text: "Because Dad lied to both of us." }, { speaker: "mira", text: "Or you did." }], "Over-the-shoulder shot, Jon by the window, rain outside", ["mira", "jon"]),
    sc(3, [{ speaker: "narrator", text: "The buyer was due at nine." }], "Wall clock showing nearly nine, shallow focus", []),
    sc(4, [{ speaker: "mira", text: "Then we tell him the truth." }, { speaker: "jon", text: "He already knows." }], "Doorbell light glowing in a dark hallway, Mira turning", ["mira", "jon"]),
  ];
  return {
    title: `[mock] ${topic}`, format: format.id, hook: "You sold it. Without asking me.", scenes,
    cta: "Who rang the bell?", cast,
    locks: cast.map(c => ({ id: c.id, label: c.name, phrase: c.look })),
    realisticAI: format.requiresAIDisclosure,
  };
}
