/**
 * Universal Beat Blueprint (Stage 1A): breaks script writing into two small, grounded steps so even
 * weaker/cheaper LLMs produce concrete, specific, step-by-step scenes across ALL 6 formats:
 *   - teaching     (howto, math/science/mechanism explainers)
 *   - documentary  (stickman-doc, history/biography/evidence explainers)
 *   - story        (animated-story, drama, mythic, fictional narratives)
 *
 * Saved as `blueprint.json` in the project directory before `script.json` is written.
 */
import { existsSync } from "node:fs";
import { log, readJson, writeJson } from "../lib/util.ts";
import { completeJson } from "../providers/llm.ts";
import { depthProfileOf } from "../engine/scene-gates.ts";
import type { Brief, Project } from "../project.ts";
import type { FormatId, NarrativeMode } from "../types.ts";

export interface SceneFrame {
  /** Concrete place + era/time + lighting ("1793 Paris cobblestone square, dusk"). */
  setting: string;
  /** Exact topic/story-native people, creatures, objects, or mechanisms visible in THIS beat. */
  subjects: string[];
  /** Observable physical verb ("scribe presses wax seal", "rod tip turns red-hot"). */
  action: string;
  /** Visual state at beat start. */
  before: string;
  /** Visual state at beat end (must visibly differ from `before`). */
  after: string;
  /** 2-4 concrete details (dates/clothing/architecture; clues/props; equations/units). */
  groundingDetails: string[];
  /** Entity IDs (locks) visible in this scene for visual continuity. */
  continuityRefs: string[];
  /** Optional flow handoff from the preceding beat. */
  transitionFromPrev?: string;
  /** Optional short crisp on-screen stamp (date/place, chapter, worked equation, stat). */
  onScreenCard?: string;
}

export interface BlueprintEntity {
  id: string;
  label: string;
  kind: "character" | "location" | "object" | "system";
  fixedLook: string;
}

export interface BlueprintBeat {
  number: number;
  role: string;
  beatGoal: string;
  /** "THEREFORE..." or "BUT..." causal link to prevent flat "and then" lists. */
  causeLink: string;
  /** Concrete fact, dialogue cue, or worked step spoken during this beat. */
  narrationCue: string;
  /** For teaching examples: explicit intermediate steps shown/spoken inside this beat. */
  workedSteps?: string[];
  frame: SceneFrame;
}

export interface NarrativeBlueprint {
  mode: NarrativeMode;
  premise: string;
  periodOrWorld: string;
  scopeOrRules?: string;
  entities: BlueprintEntity[];
  requestedCount?: { kind: "examples" | "steps" | "events" | "chapters"; count: number };
  beats: BlueprintBeat[];
  endingPayoff: string;
  at?: string;
  provider?: string;
}

export const blueprintPath = (pr: Project) => pr.p("blueprint.json");
export const loadBlueprint = (pr: Project): NarrativeBlueprint | null =>
  existsSync(blueprintPath(pr)) ? readJson<NarrativeBlueprint>(blueprintPath(pr)) : null;

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
};

/** Detect explicit counts requested in topic/notes ("two real examples", "3 steps", "five events"). */
export function detectRequestedCount(topic: string, notes = ""): { kind: "examples" | "steps" | "events" | "chapters"; count: number } | undefined {
  const txt = `${topic} ${notes}`.toLowerCase();
  const re = /\b(\d+|one|two|three|four|five|six|seven|eight)\s+(?:real|concrete|practical|historical|worked|short|main|key|major|simple|baby|quick|clear|different|famous|actual)?\s*(examples?|steps?|cases?|events?|moments?|turning points?|chapters?|reasons?|mistakes?)\b/;
  const m = txt.match(re);
  if (!m) return undefined;
  const count = NUMBER_WORDS[m[1]] ?? Number(m[1]);
  if (!Number.isFinite(count) || count < 2 || count > 8) return undefined;
  const noun = m[2];
  const kind = /example|case/.test(noun) ? "examples"
    : /step|mistake/.test(noun) ? "steps"
    : /event|moment|turning/.test(noun) ? "events"
    : "chapters";
  return { kind, count };
}

/** Auto-detect narrative mode from format + topic/notes (unless the user picked an explicit override). */
export function detectNarrativeMode(format: FormatId, topic: string, notes = "", explicit?: NarrativeMode): NarrativeMode {
  if (explicit === "teaching" || explicit === "documentary" || explicit === "story") return explicit;
  if (format === "animated-story" || format === "drama" || format === "mythic") return "story";
  if (format === "howto") return "teaching";
  const txt = `${topic} ${notes}`.toLowerCase();
  if (format === "stickman-doc") return "documentary";
  // Inside `explainer`, distinguish history/documentary vs fiction vs teaching cleanly:
  if (/\b(fictional|short story|once upon|folklore|legend of|ghost story|tale of|fiction)\b/.test(txt)) return "story";
  if (/\b(history|historical|biography|century|empire|war|battle|treaty|dynasty|revolution|ancient|medieval|roman|victorian|origin of|rise and fall|fall of|true story|documentary|1\d{3}|20\d{2}|bc|bce|ad)\b/.test(txt)
    && !/\b(how to solve|tutorial|equation|formula|derivative|integral|algorithm|step by step)\b/.test(txt)) {
    return "documentary";
  }
  return "teaching";
}

/** Target duration range from brief.durationSeconds (with fallback to format.targetSeconds). */
export function targetRangeOf(pr: Project, brief?: Pick<Brief, "durationSeconds">): [number, number] {
  const d = brief?.durationSeconds ?? pr.durationSeconds;
  if (typeof d === "number" && Number.isFinite(d) && d >= 10) {
    return [Math.max(8, Math.round(d * 0.9)), Math.round(d * 1.1)];
  }
  return pr.format.targetSeconds;
}

/** Validate a blueprint strictly enough to catch vague/incomplete drafts from weaker LLMs. */
export function validateBlueprint(raw: any, mode: NarrativeMode, req?: NarrativeBlueprint["requestedCount"]): NarrativeBlueprint {
  const errs: string[] = [];
  if (!raw || typeof raw !== "object") throw new Error("Blueprint must be a JSON object");
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const premise = str(raw.premise);
  const periodOrWorld = str(raw.periodOrWorld);
  const endingPayoff = str(raw.endingPayoff);
  if (!premise) errs.push("premise must be a non-empty string");
  if (!periodOrWorld) errs.push("periodOrWorld must name the real era/place, world, or domain");
  if (!endingPayoff) errs.push("endingPayoff must be a non-empty string");

  const entities: BlueprintEntity[] = Array.isArray(raw.entities) ? raw.entities.map((e: any, i: number) => ({
    id: str(e?.id).toLowerCase().replace(/[^a-z0-9_-]/g, "") || `e${i + 1}`,
    label: str(e?.label),
    kind: (["character", "location", "object", "system"].includes(e?.kind) ? e.kind : "object") as BlueprintEntity["kind"],
    fixedLook: str(e?.fixedLook),
  })).filter((e: BlueprintEntity) => e.label && e.fixedLook) : [];

  const beatsRaw = Array.isArray(raw.beats) ? raw.beats : [];
  if (beatsRaw.length < 4) errs.push(`beats must have >= 4 entries (got ${beatsRaw.length})`);

  const beats: BlueprintBeat[] = beatsRaw.map((b: any, i: number) => {
    const f = b?.frame ?? {};
    const subjects = Array.isArray(f.subjects) ? f.subjects.map(str).filter(Boolean) : [];
    const groundingDetails = Array.isArray(f.groundingDetails) ? f.groundingDetails.map(str).filter(Boolean) : [];
    const continuityRefs = Array.isArray(f.continuityRefs) ? f.continuityRefs.map(str).filter(Boolean) : [];
    const workedSteps = Array.isArray(b?.workedSteps) ? b.workedSteps.map(str).filter(Boolean) : undefined;
    const beat: BlueprintBeat = {
      number: Number(b?.number) || i + 1,
      role: str(b?.role) || "beat",
      beatGoal: str(b?.beatGoal),
      causeLink: str(b?.causeLink),
      narrationCue: str(b?.narrationCue),
      ...(workedSteps?.length ? { workedSteps } : {}),
      frame: {
        setting: str(f.setting),
        subjects,
        action: str(f.action),
        before: str(f.before),
        after: str(f.after),
        groundingDetails,
        continuityRefs,
        ...(str(f.transitionFromPrev) ? { transitionFromPrev: str(f.transitionFromPrev) } : {}),
        ...(str(f.onScreenCard) ? { onScreenCard: str(f.onScreenCard) } : {}),
      },
    };
    if (!beat.frame.setting) errs.push(`beats[${i}].frame.setting missing`);
    if (!beat.frame.subjects.length) errs.push(`beats[${i}].frame.subjects must list >= 1 concrete object/person/mechanism`);
    if (!beat.frame.action) errs.push(`beats[${i}].frame.action missing (name an observable physical verb)`);
    if (!beat.frame.before || !beat.frame.after) errs.push(`beats[${i}].frame.before and .after are both required`);
    if (beat.frame.before && beat.frame.after && beat.frame.before.toLowerCase() === beat.frame.after.toLowerCase()) {
      errs.push(`beats[${i}].frame.after must visibly change from frame.before`);
    }
    if (beat.frame.groundingDetails.length < 1) errs.push(`beats[${i}].frame.groundingDetails needs concrete details`);
    return beat;
  });

  if (mode === "story" && entities.length === 0) {
    errs.push("story mode must declare at least 1 recurring character or location in entities with a fixedLook");
  }
  if (req?.kind === "examples") {
    const exBeats = beats.filter(b => /example|case|worked|demo/i.test(b.role));
    if (exBeats.length < req.count) {
      errs.push(`topic requested ${req.count} examples, so include at least ${req.count} beats with role containing "example" (got ${exBeats.length})`);
    }
    for (const eb of exBeats) {
      if ((eb.workedSteps?.length ?? 0) < 2) {
        errs.push(`example beat ${eb.number} needs workedSteps with >= 2 explicit intermediate transformations`);
      }
    }
  }
  if (req?.kind === "steps") {
    const stepBeats = beats.filter(b => /step|action|method/i.test(b.role));
    if (stepBeats.length < req.count) {
      errs.push(`topic requested ${req.count} steps, so include at least ${req.count} beats with role containing "step" (got ${stepBeats.length})`);
    }
  }
  if (mode === "teaching" && req?.kind === "examples" && !str(raw.scopeOrRules)) {
    errs.push("teaching mode with multiple examples must fill scopeOrRules (when the method works vs does not apply)");
  }

  if (errs.length) throw new Error(`Invalid blueprint.json:\n - ${errs.join("\n - ")}`);
  return {
    mode,
    premise,
    periodOrWorld,
    ...(str(raw.scopeOrRules) ? { scopeOrRules: str(raw.scopeOrRules) } : {}),
    entities,
    ...(req ? { requestedCount: req } : {}),
    beats,
    endingPayoff,
  };
}

function modeRules(mode: NarrativeMode, req?: NarrativeBlueprint["requestedCount"]): string {
  if (mode === "teaching") {
    return `MODE: TEACHING / HOW-TO (concrete, step-by-step, zero hand-waving)
- Break the topic into crystal-clear baby steps + concrete worked examples${req ? ` (MUST include at least ${req.count} distinct ${req.kind}!)` : ""}.
- On every example beat, include \`workedSteps\`: >= 2 explicit intermediate steps (e.g. exact algebra "u = X(x)T(t)", "XT' = aX''T", "T'/(aT) = X''/X = -lambda", OR concrete numbers/input->output states). NEVER jump straight from problem to answer!
- State \`scopeOrRules\`: when this method works and where it stops applying (never claim one equation predicts everything).
- In \`frame.subjects\`, list the ACTUAL physical thing being taught (e.g. "1D copper rod with cold ends", "vibrating guitar string anchored at both bridges") — NEVER template placeholder props.
- Put exact equations/units/step labels in \`frame.onScreenCard\`; keep \`narrationCue\` natural plain English (no awkward subscript reading like "u sub x x").`;
  }
  if (mode === "documentary") {
    return `MODE: HISTORY / DOCUMENTARY (grounded, sourced, era-authentic)
- Build a real chronological or causal spine: setting/status quo -> catalyst -> turning point -> consequence -> modern echo.
- Ground EVERY beat in real dates, named places, actors, institutions, or artifacts from the evidence pack (never invent quotes, dates, or percentages).
- Use \`frame.onScreenCard\` for crisp date/place stamps (e.g. "1793 · Paris", "15,000 BCE").
- In \`frame.groundingDetails\`, specify authentic period/domain details (era clothing, architecture, maps/borders, trade routes, tools, documents, physical evidence).
- In \`causeLink\`, state the real historical cause ("THEREFORE the treasury collapsed" / "BUT the treaty excluded...") — never flat "and then".`;
  }
  return `MODE: FICTION / STORY / DRAMA / MYTHIC (show, don't tell; concrete & continuous)
- Declare every recurring character, creature, and main location in \`entities\` with a vivid, unchanging \`fixedLook\` (age, clothes, colors, distinguishing prop/mark).
- Build a dramatic arc driven by want -> obstacle -> choice -> reversal -> payoff/loop/cliffhanger.
- Every beat's \`causeLink\` MUST be "THEREFORE..." or "BUT..." — never "and then".
- Every beat's \`frame\` MUST show observable physical action (what hands, faces, props, weather, and doors actually do — never passive summaries like "she felt sad").
- Keep prop, weather, injury, and location continuity across consecutive beats in \`continuityRefs\` and \`transitionFromPrev\`.`;
}

export async function planBlueprint(
  pr: Project,
  brief: Brief,
  evidence: string,
  guideContext: string,
  opts: { force?: boolean; mode?: NarrativeMode } = {},
): Promise<NarrativeBlueprint> {
  const existing = loadBlueprint(pr);
  const mode = detectNarrativeMode(pr.format.id, brief.topic, brief.notes, opts.mode ?? brief.narrativeMode);
  const req = detectRequestedCount(brief.topic, brief.notes);
  if (existing && !opts.force && existing.mode === mode) return existing;

  const [lo, hi] = targetRangeOf(pr, brief);
  const mid = Math.round((lo + hi) / 2);
  const profile = depthProfileOf(mid);
  const minBeats = profile === "deep-lesson"
    ? Math.max(8, Math.min(28, Math.round(mid / 24)))
    : profile === "deep-short"
      ? Math.max(6, Math.min(22, Math.round(mid / 12)))
      : Math.max(4, Math.min(18, Math.round(mid / 8)));
  const maxBeats = profile === "deep-lesson"
    ? Math.max(minBeats + 4, Math.min(48, Math.round(mid / 12)))
    : profile === "deep-short"
      ? Math.max(minBeats + 3, Math.min(32, Math.round(mid / 7)))
      : Math.max(minBeats + 2, Math.min(24, Math.round(mid / 5)));
  const tierRules = profile === "deep-lesson" && mode === "teaching"
    ? `\nDEEP-LESSON PEDAGOGY (${mid}s):\n- Follow: Intuition → Concrete Numerical Example → General Symbol/Formula → Dual Verification (geometric + algebraic/series) → Real-World Applications & Scope Limits (~15-25% of runtime).\n- Introduce each building block separately BEFORE combining them (never drop a PDE, Greek constant, or α/λ/c before explaining its physical meaning).\n- Plan a persistent color-locked concept HUD legend (e.g. one fixed color per variable/idea) and progressive evolving canvases (15-45s) where one diagram builds step by step.`
    : profile === "deep-short"
      ? `\nDEEP-SHORT RHYTHM (${mid}s):\n- Group beats into 4-6 clear chapters with clean chapter-card landmarks ("Step 1", "Step 2", ...), giving each idea one literal dedicated frame.\n- State uncertainty ranges honestly on disputed counts or broad scientific estimates.`
      : "";

  const sys = `You are a master story & documentary beat planner. Before anyone writes narration or draws a frame, you map out concrete, grounded beats so every single shot shows real detail — never vague summaries and never placeholder template props.

${modeRules(mode, req)}${tierRules}

Return ONLY JSON matching:
{
  "mode": "${mode}",
  "premise": "core question or dramatic logline",
  "periodOrWorld": "real era/place, world rules, or technical domain",
  "scopeOrRules": "scope limit (teaching), evidence caveat (doc), or world rule (story)",
  "entities": [{"id":"short_id","label":"Name","kind":"character|location|object|system","fixedLook":"fixed visual description"}],
  "beats": [
    {
      "number": 1,
      "role": "hook|setup|step|example|turning-point|escalation|climax|consequence|payoff",
      "beatGoal": "what changes in understanding or plot",
      "causeLink": "THEREFORE ... or BUT ...",
      "narrationCue": "concrete spoken point / dialogue cue",
      "workedSteps": ["only for teaching example beats: >=2 explicit steps"],
      "frame": {
        "setting": "concrete place + era/time + lighting",
        "subjects": ["exact person/object/mechanism visible in THIS beat"],
        "action": "observable physical verb/motion",
        "before": "visual state at beat start",
        "after": "visibly changed state at beat end",
        "groundingDetails": ["2-4 concrete era/story/math details"],
        "continuityRefs": ["entity id(s)"],
        "transitionFromPrev": "smooth visual/camera handoff from previous beat",
        "onScreenCard": "short date/place/equation/chapter card"
      }
    }
  ],
  "endingPayoff": "concrete takeaway, modern echo, twist, loop, or cliffhanger"
}`;

  const user = [
    `FORMAT: ${pr.format.label} (${pr.format.id})`,
    `TOPIC: ${brief.topic}`,
    `TARGET LENGTH: ~${mid}s (${lo}-${hi}s) → plan ${minBeats}-${maxBeats} distinct beats`,
    brief.notes ? `NOTES: ${brief.notes}` : "",
    req ? `REQUIRED COUNT: at least ${req.count} ${req.kind}` : "",
    guideContext ? guideContext.trim() : "",
    evidence ? `\n${evidence}` : "",
    "Return ONLY the JSON blueprint.",
  ].filter(Boolean).join("\n");

  const r = await completeJson(
    pr.config.providers.llm,
    {
      system: sys,
      user,
      mock: () => mockBlueprint(brief.topic, mode, req, Math.max(5, Math.min(8, minBeats))),
    },
    raw => validateBlueprint(raw, mode, req),
  );
  const bp: NarrativeBlueprint = { ...r.value, at: new Date().toISOString(), provider: r.provider };
  writeJson(blueprintPath(pr), bp);
  log.info(`blueprint (${bp.mode}): ${bp.beats.length} grounded beat(s), ${bp.entities.length} entity lock(s) via ${r.provider}`);
  return bp;
}

export function mockBlueprint(
  topic: string,
  mode: NarrativeMode,
  req?: NarrativeBlueprint["requestedCount"],
  beatCount = 5,
): NarrativeBlueprint {
  const n = Math.max(beatCount, req?.kind === "examples" ? req.count + 3 : 5);
  const entities: BlueprintEntity[] = mode === "story"
    ? [{ id: "traveler", label: "Traveler", kind: "character", fixedLook: "tall traveler in patched indigo cloak carrying a brass oil lantern" }]
    : [{ id: "subject", label: topic.slice(0, 32), kind: mode === "documentary" ? "location" : "system", fixedLook: `grounded visual model of ${topic}` }];

  const beats: BlueprintBeat[] = Array.from({ length: n }, (_, i) => {
    const isEx = req?.kind === "examples" && i >= 2 && i < 2 + req.count;
    const isStep = req?.kind === "steps" && i >= 1 && i < 1 + req.count;
    const role = i === 0 ? "hook" : i === n - 1 ? "payoff" : isEx ? "example" : isStep ? "step" : i === 1 ? "setup" : "escalation";
    return {
      number: i + 1,
      role,
      beatGoal: `Advance ${topic} at beat ${i + 1}`,
      causeLink: i === 0 ? "Opening question" : i % 2 === 0 ? "THEREFORE the next change occurs" : "BUT a constraint reshapes what happens",
      narrationCue: isEx ? `Worked example ${i - 1} for ${topic}` : `Concrete beat ${i + 1} for ${topic}`,
      ...(isEx ? { workedSteps: ["Start state: identify inputs and rule", "Intermediate step: apply transformation", "Result: compare ending state"] } : {}),
      frame: {
        setting: mode === "documentary" ? `Archive setting for ${topic}, daylight` : mode === "story" ? `Rain-lit cobblestone street at dusk, beat ${i + 1}` : `Clean schematic workspace for ${topic}, beat ${i + 1}`,
        subjects: mode === "story" ? ["Traveler", `lantern clue ${i + 1}`] : [`${topic} component ${i + 1}`, `indicator ${i + 1}`],
        action: i % 2 === 0 ? "reveals the key change in close-up" : "moves from initial state to transformed state",
        before: `Initial configuration at beat ${i + 1}`,
        after: `Transformed outcome at beat ${i + 1}`,
        groundingDetails: [`concrete detail ${i + 1}A`, `label/value ${i + 1}B`],
        continuityRefs: [entities[0].id],
        ...(i > 0 ? { transitionFromPrev: "smooth push-in handoff preserving palette and horizon" } : {}),
        onScreenCard: mode === "documentary" ? `Chapter ${i + 1}` : isEx ? `Example ${i - 1}` : `Step ${i + 1}`,
      },
    };
  });
  return {
    mode,
    premise: topic,
    periodOrWorld: mode === "documentary" ? "Historical record" : mode === "story" ? "Fictional coastal town, late autumn" : `${topic} domain`,
    scopeOrRules: "Mock blueprint scope note: verified constraints apply.",
    entities,
    ...(req ? { requestedCount: req } : {}),
    beats,
    endingPayoff: `Clear resolution tying back to ${topic}.`,
  };
}

/** Compact prompt block instructing the script writer to follow blueprint.json beat-by-beat. */
export function blueprintBrief(bp: NarrativeBlueprint | null): string {
  if (!bp) return "";
  const lines = [
    `BEAT BLUEPRINT (follow EVERY beat — mode: ${bp.mode.toUpperCase()}):`,
    `- Premise: ${bp.premise}`,
    `- Period / World / Domain: ${bp.periodOrWorld}`,
    ...(bp.scopeOrRules ? [`- Scope / Rules / Caveat: ${bp.scopeOrRules}`] : []),
    ...(bp.entities.length ? [`- Entity Locks (declare these in \`locks\` and reference IDs in \`visual.uses\`): ${bp.entities.map(e => `${e.id} ("${e.label}" — ${e.fixedLook})`).join("; ")}`] : []),
    ...bp.beats.map(b => [
      `  ${b.number}. [${b.role}] ${b.beatGoal} (${b.causeLink})`,
      `     CUE: ${b.narrationCue}${b.workedSteps?.length ? ` | STEPS: ${b.workedSteps.join(" -> ")}` : ""}`,
      `     SETTING: ${b.frame.setting} | SUBJECTS: ${b.frame.subjects.join(", ")} | ACTION: ${b.frame.action} (${b.frame.before} -> ${b.frame.after})`,
      `     DETAILS: ${b.frame.groundingDetails.join(", ")}${b.frame.onScreenCard ? ` | ON-SCREEN: "${b.frame.onScreenCard}"` : ""}${b.frame.transitionFromPrev ? ` | FLOW: ${b.frame.transitionFromPrev}` : ""}`,
    ].join("\n")),
    `- Ending payoff: ${bp.endingPayoff}`,
    `Copy each beat's grounded frame fields (setting, subjects, action, before, after, groundingDetails, transitionFromPrev) into \`scenes[i].visual\` alongside a vivid \`visual.prompt\`.`,
  ];
  return lines.join("\n");
}
