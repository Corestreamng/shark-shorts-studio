import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../lib/util.ts";
import type { ConversationOptions, FormatConfig, Script, StudioConfig } from "../types.ts";
import { cleanPace, paceOf } from "./pace.ts";
import type { ArtStyle, DramaStyle } from "../styles.ts";
import { dramaBrief } from "../styles.ts";
import { readRepoStyleDoc } from "../explainer/repo.ts";

export interface Styles { style?: ArtStyle | null; dramaStyle?: DramaStyle | null; config?: StudioConfig; conversation?: ConversationOptions }

function conversationRules(conv?: ConversationOptions, style?: ArtStyle | null): string {
  const byName = conv?.addressByName !== false;
  const depth = conv?.characterDepth !== false;
  const preset = conv?.presetId ? style?.personalities?.find(p => p.id === conv.presetId) : undefined;
  const dynamicTone = conv?.dynamicTone || preset?.dynamicTone;
  const chars = conv?.characters?.length ? conv.characters : (preset?.characters ?? []);
  const rules = [
    `CONVERSATIONAL / MULTI-CHARACTER SCRIPTS: when the topic, notes, or requested characters call for two or more speakers talking (for example Max and Greg, host and guest, or interviewer and expert), declare them cleanly in top-level \`cast\` (each with \`id\`, \`name\`, \`persona\`, \`voice\`: "male"|"female"|"narrator", and distinct \`kokoroVoice\` values such as "am_adam" for Max and "bm_george" for Greg, or "af_heart"/"bf_emma") and break every scene's speech into ordered \`scenes[].lines: [{ "speaker": "<cast id>", "text": "..." }]\` matching \`narration\` word-for-word.`,
    depth
      ? `- CHARACTER DEPTH (important): give each speaker distinct CHARACTER — point of view, temperament, cadence, natural conversational reactions ("Hold on...", "Wait seriously?", "Look at the sheet...", "Yeah, on paper maybe..."), and emotional stakes. NEVER write flat, robotic Q&A bots where one speaker reads textbook questions and the other recites dry definitions.`
      : `- CHARACTER TONE: keep speaker exchanges concise and direct without theatrical banter.`,
    ...(dynamicTone ? [`- CONVERSATION DYNAMIC / VIBE: ${dynamicTone}.`] : []),
    byName
      ? `- NAMES IN DIALOGUE: have characters naturally call each other by name ONLY when relevant to the beat (for instance an opening callout "Greg, my feed says...", a skeptical reaction "Hold on, Max...", a pointed pivot, or a sign-off "...Max!") — natural and sparse, NEVER forcing names into every turn.`
      : `- NAMES IN DIALOGUE: do NOT have speakers call each other by name aloud inside spoken lines; let natural turn-taking and distinct voices carry the dialogue.`,
  ];
  if (chars.length) {
    const desc = chars.map(c => `- ${c.name}${c.role ? ` (${c.role})` : ""}${c.kokoroVoice ? ` [kokoroVoice: ${c.kokoroVoice}]` : ""}${c.persona ? `: ${c.persona}` : ""}`).join("\n");
    rules.push(`REQUESTED CAST & PERSONALITIES:\n${desc}\nUse these exact character names, personalities, and Kokoro voice IDs in \`cast\` and write dialogue true to each character's voice.`);
  } else if (style?.personalities?.length) {
    rules.push(`AVAILABLE STYLE ARCHETYPES (if multi-character dialogue fits the prompt): ${style.personalities.slice(0, 3).map(p => `${p.label} (${p.blurb})`).join("; ")}.`);
  }
  return rules.join("\n");
}

function styleDocExcerpt(style?: ArtStyle | null): string {
  if (!style?.explainerExample) return "";
  try {
    const doc = readRepoStyleDoc(style.explainerExample);
    if (!doc) return "";
    return doc.split(/\r?\n/).slice(0, 26).join("\n").slice(0, 1200);
  } catch { return ""; }
}

/** Writer prompt: format rules + craft + the chosen art style (visual medium) + the drama style when one applies. */
export function systemPrompt(format: FormatConfig, st: Styles = {}) {
  const parts = [basePrompt(format, st.config ? paceOf(st.config, st.style?.delivery).wordsPerSecond : cleanPace(st.style?.delivery ?? undefined).wordsPerSecond)];
  if (st.style) {
    const guide = styleDocExcerpt(st.style);
    parts.push(`ART STYLE: ${st.style.label}. ${st.style.blurb}\nWrite every visual.prompt so it can be drawn or shot in this medium (${st.style.imagePrompt}). Do not repeat the style words in each prompt; they are added automatically.${guide ? `\n\nSTYLE STAGING GUIDE:\n${guide}` : ""}`);
  }
  if (st.style?.graphics === "code") {
    const midSec = Math.round((format.targetSeconds[0] + format.targetSeconds[1]) / 2);
    const minScenes = Math.max(4, Math.min(20, Math.round(midSec / 6.5)));
    const maxScenes = Math.max(minScenes + 3, Math.min(34, Math.round(midSec / 3.8)));
    const continuityRule = st.style.explainerExample
      ? `CONTINUOUS SINGLE-SHOT FILM: Scene 1 establishes the hero 3D/Canvas world in the exact visual style of "${st.style.label}". Every subsequent scene (s2..sN) MUST be a smooth continuation of that SAME shot and hero assembly — orbiting, zooming, sliding plates apart into a cutaway, highlighting a subsystem, injecting flow/particles, or updating live readouts. NEVER cut away to an unrelated slide or a different object!`
      : `Keep ONE clear visual idea per scene (~4-7 seconds, <= 22 words per scene so visuals keep pacing lively), evolving continuously from scene to scene.`;
    parts.push(`DIAGRAM SCENES: every scene is part of an animated 3D/Canvas visual film drawn in code, not a generic photo or slide deck. ${continuityRule} Write each visual.prompt as a precise camera + hero action brief matching "${st.style.label}": what moves, what opens/reveals/glows, and which label or number appears. Use onScreen for the single punchy headline, key number, or equation (e.g. "≈ 470 ns", "1,150°C"). Structure the narrative with a crisp startle hook, intuitive intuition vs misconception, step-by-step physical/logical mechanism with real numbers, concrete consequences, and a memorable closing beat. Target ${minScenes}-${maxScenes} scenes across the ~${midSec}s video.`);
  }
  parts.push(conversationRules(st.conversation, st.style));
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
  const midSec = Math.round((format.targetSeconds[0] + format.targetSeconds[1]) / 2);
  const [lo, hi] = wordBudget(format.targetSeconds, wps);
  return `${fmt}\n\n${craft}\n\nTarget duration: ~${midSec} seconds (acceptable range ${format.targetSeconds[0]}-${format.targetSeconds[1]} seconds). Narration runs at ~${wps} words/second (pauses included), so write ${lo}-${hi} words of spoken narration across all scenes combined — hit the middle of that budget closely.\n\n${schema}`;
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
