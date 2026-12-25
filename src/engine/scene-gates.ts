/**
 * Universal zero-LLM deterministic scene gates (Stage 1C + QA).
 * Catches weak-LLM failures across ALL 6 formats (teaching, documentary, story):
 *   - duration word-budget mismatch
 *   - template demo-noun leakage into scripts/locks
 *   - vague/ungrounded visual prompts
 *   - repetitive adjacent visuals
 *   - filler cliches & TTS-unfriendly speech
 *   - mode-specific gates (worked steps & example counts, timeline anchors, cast/lock continuity)
 */
import type { NarrativeMode, Script, Timing } from "../types.ts";
import type { StyleGrammar } from "../styles/grammar.ts";
import { detectRequestedCount, type NarrativeBlueprint } from "../pipeline/blueprint.ts";

export interface GateResult {
  name: string;
  level: "pass" | "warn" | "fail";
  detail: string;
  scenes: string[];
  fixInstruction?: string;
}

const asList = (x: unknown): string[] => Array.isArray(x) ? x.map(String).filter(Boolean) : typeof x === "string" && x.trim() ? [x.trim()] : [];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const CAMERA_AND_STOP = new Set([
  "the", "a", "an", "and", "or", "of", "in", "on", "at", "to", "for", "with", "from", "by", "as", "into", "over",
  "under", "through", "is", "are", "was", "were", "that", "this", "its", "their", "shot", "close", "closeup",
  "wide", "medium", "angle", "low", "high", "top", "down", "camera", "zoom", "pan", "push", "pull", "slow", "slowly",
  "gently", "smooth", "smoothly", "reveals", "shows", "showing", "frame", "scene", "background", "lighting",
  "light", "dark", "glow", "glowing", "label", "labels", "text", "screen", "cut", "fade", "moves", "moving",
]);

function contentTokens(text: string, ignore = new Set<string>()): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length < 3 || CAMERA_AND_STOP.has(w) || ignore.has(w)) continue;
    out.add(w);
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** 1. Duration word budget: keeps spoken length near brief.durationSeconds (not 106s for 90s or 40s for 90s). */
export function checkDurationBudget(
  script: Script,
  range: [number, number],
  wps = 2.65,
  timing?: Timing | null,
): GateResult {
  if (timing) {
    const ok = timing.total >= range[0] && timing.total <= range[1];
    return {
      name: "duration-budget",
      level: ok ? "pass" : "warn",
      detail: `${timing.total.toFixed(1)}s vs target ${range[0]}-${range[1]}s`,
      scenes: [],
      ...(!ok ? {
        fixInstruction: timing.total > range[1]
          ? `Tighten narration across scenes so total runtime fits within ${range[0]}-${range[1]}s.`
          : `Expand concrete grounded beats so total runtime reaches ${range[0]}-${range[1]}s.`,
      } : {}),
    };
  }
  const totalWords = script.scenes.reduce((sum, sc) => sum + sc.narration.trim().split(/\s+/).filter(Boolean).length, 0);
  const loWords = Math.floor(range[0] * wps * 0.85);
  const hiWords = Math.ceil(range[1] * wps * 1.15);
  const estSec = Math.round(totalWords / wps);
  const ok = totalWords >= loWords && totalWords <= hiWords;
  return {
    name: "duration-budget",
    level: ok ? "pass" : "warn",
    detail: `${totalWords} words (~${estSec}s at ${wps} wps; target ${range[0]}-${range[1]}s, ~${loWords}-${hiWords} words)`,
    scenes: [],
    ...(!ok ? {
      fixInstruction: totalWords > hiWords
        ? `Trim word count from ${totalWords} to roughly ${Math.round((loWords + hiWords) / 2)} words (tighter sentences, keep every real step/detail).`
        : `Add concrete grounded detail so narration moves from ${totalWords} to roughly ${Math.round((loWords + hiWords) / 2)} words.`,
    } : {}),
  };
}

/** 2. Demo-noun leak: catches upstream template nouns (e.g. "matrix panels", "vertical spines", "brass tokens"). */
export function checkDemoNounLeak(script: Script, grammar: StyleGrammar): GateResult {
  if (!grammar.bannedDemoNouns.length) {
    return { name: "demo-noun-leak", level: "pass", detail: "no template demo nouns to guard", scenes: [] };
  }
  const hits: { where: string; noun: string }[] = [];
  const scenes = new Set<string>();
  const scanText = (text: string, where: string, sceneId?: string) => {
    for (const noun of grammar.bannedDemoNouns) {
      const re = new RegExp(`\\b${escapeRe(noun)}\\b`, "i");
      if (re.test(text)) {
        hits.push({ where, noun });
        if (sceneId) scenes.add(sceneId);
      }
    }
  };
  for (const l of script.locks ?? []) scanText(l.phrase, `lock:${l.id}`);
  for (const sc of script.scenes) {
    const v = sc.visual;
    const blob = [v.prompt, v.setting ?? "", ...asList(v.subjects), ...asList(v.groundingDetails)].join(" ");
    scanText(blob, sc.id, sc.id);
  }
  if (!hits.length) return { name: "demo-noun-leak", level: "pass", detail: "0 template demo-noun leaks", scenes: [] };
  const sample = [...new Set(hits.map(h => h.noun))].slice(0, 8);
  const locs = [...new Set(hits.map(h => h.where))].slice(0, 6);
  return {
    name: "demo-noun-leak",
    level: "fail",
    detail: `leaked demo noun(s) [${sample.join(", ")}] in ${locs.join(", ")}`,
    scenes: [...scenes],
    fixInstruction: `Remove leaked style-template nouns (${sample.join(", ")}) from visual prompts and locks; replace them with the actual people, places, artifacts, or mechanisms this script talks about (keep only the style's palette, lighting, typography, and medium).`,
  };
}

/** 3. Scene grounding: every scene needs concrete setting/subject/action, never abstract filler visuals. */
export function checkSceneGrounding(script: Script): GateResult {
  const VAGUE_VISUAL_RE = /\b(abstract (?:background|concept|visual|glowing|animation|shapes)|dramatic vibes?|dynamic background|generic (?:background|icon|slide)|cool graphic|nice illustration)\b/i;
  const bad: string[] = [];
  for (const sc of script.scenes) {
    const p = sc.visual.prompt.trim();
    const wordCount = p.split(/\s+/).filter(Boolean).length;
    if (wordCount < 4 || VAGUE_VISUAL_RE.test(p)) bad.push(sc.id);
  }
  return {
    name: "scene-grounding",
    level: bad.length ? "fail" : "pass",
    detail: bad.length ? `vague/under-specified visual prompt in ${bad.join(", ")}` : "all scenes have grounded visual descriptions",
    scenes: bad,
    ...(bad.length ? {
      fixInstruction: `Rewrite visual.prompt for ${bad.join(", ")} to name a concrete setting/place, exact subject(s)/object(s), and an observable physical action with before->after change.`,
    } : {}),
  };
}

/** 4. Visual diversity: catches scripts describing the exact same static object/framing across consecutive scenes. */
export function checkVisualDiversity(script: Script): GateResult {
  if (script.scenes.length < 3) return { name: "visual-diversity", level: "pass", detail: "too few scenes to compare", scenes: [] };
  const lockWords = new Set<string>();
  for (const l of script.locks ?? []) for (const w of l.label.toLowerCase().split(/\W+/)) if (w.length >= 3) lockWords.add(w);
  const similarPairs: string[] = [];
  const scenes = new Set<string>();
  for (let i = 1; i < script.scenes.length; i++) {
    const prev = script.scenes[i - 1], cur = script.scenes[i];
    const a = contentTokens(prev.visual.prompt, lockWords);
    const b = contentTokens(cur.visual.prompt, lockWords);
    const sim = jaccard(a, b);
    if (sim >= 0.72) {
      similarPairs.push(`${prev.id}/${cur.id} (${Math.round(sim * 100)}%)`);
      scenes.add(cur.id);
    }
  }
  const ratio = similarPairs.length / (script.scenes.length - 1);
  const level: GateResult["level"] = ratio >= 0.5 ? "fail" : similarPairs.length >= 2 ? "warn" : "pass";
  return {
    name: "visual-diversity",
    level,
    detail: similarPairs.length ? `repetitive visual prompts: ${similarPairs.slice(0, 4).join(", ")}` : "every transition brings a distinct visual beat",
    scenes: [...scenes],
    ...(level !== "pass" ? {
      fixInstruction: `Make ${[...scenes].join(", ")} visually distinct from their preceding scenes: change the subject state, viewpoint, location, artifact, or mechanism shown instead of repeating the same frame description.`,
    } : {}),
  };
}

/** 5. Filler cliches & hand-waving. */
export function checkFillerCliches(script: Script): GateResult {
  const FILLER_RE = /\b(let's dive in|without further ado|buckle up|in today's video|sound scary\?\s*relax|throughout history things changed|it was a dark and stormy|simply solve|magic trick|it just works)\b/i;
  const bad = script.scenes.filter(sc => FILLER_RE.test(sc.narration)).map(sc => sc.id);
  if (FILLER_RE.test(script.hook) && !bad.includes(script.scenes[0]?.id)) bad.unshift(script.scenes[0]?.id ?? "hook");
  return {
    name: "filler-cliches",
    level: bad.length ? "warn" : "pass",
    detail: bad.length ? `filler or hand-waving phrase in ${bad.join(", ")}` : "no filler cliches detected",
    scenes: bad,
    ...(bad.length ? {
      fixInstruction: `Replace vague filler/hand-waving in ${bad.join(", ")} with concrete facts, observable actions, or exact intermediate steps.`,
    } : {}),
  };
}

/** 6. TTS-unfriendly speech: raw subscripts spoken aloud or leaked stage directions. */
export function checkBadSpeech(script: Script): GateResult {
  const BAD_SPEECH_RE = /\b[a-z]\s+sub\s+[a-z](?:\s+[a-z])?\b|\bpartial\s+[a-z]\s+over\s+partial\b|\((?:dramatically|whispering|excitedly|pause|sighs|laughs|beat)\)|\[(?:pause|music|sfx|beat)\]/i;
  const bad = script.scenes.filter(sc => BAD_SPEECH_RE.test(sc.narration)).map(sc => sc.id);
  return {
    name: "spoken-clarity",
    level: bad.length ? "warn" : "pass",
    detail: bad.length ? `TTS-unfriendly math notation or stage direction spoken in ${bad.join(", ")}` : "narration is natural to speak aloud",
    scenes: bad,
    ...(bad.length ? {
      fixInstruction: `In ${bad.join(", ")}, move raw equation subscripts/notation to onScreen and speak plain English meaning (and remove any [pause]/(tone) stage directions from narration).`,
    } : {}),
  };
}

export type DepthProfile = "short" | "deep-short" | "deep-lesson";

/**
 * Tiered depth profile based on target runtime (in seconds):
 * - short (< 110s): tight continuous shorts (protects our 20.6s knife-sharpening benchmark)
 * - deep-short (110-269s): chapter-card explainers & frame-by-frame stickman docs (Paladin tier)
 * - deep-lesson (>= 270s): intuition-first deep math/science lessons (Engineer Sam / Sapienfeed tier)
 */
export function depthProfileOf(seconds: number): DepthProfile {
  if (!Number.isFinite(seconds) || seconds < 110) return "short";
  if (seconds < 270) return "deep-short";
  return "deep-lesson";
}

/** Catch known deductive math/physics slips observed in PDE runs (harmonics, center plucks, mislabeled ODEs). */
export function checkMathClaims(script: Script): GateResult {
  const issues: string[] = [];
  const scenes = new Set<string>();
  for (const sc of script.scenes) {
    const blob = `${sc.onScreen ?? ""} ${sc.narration} ${sc.visual.prompt} ${asList(sc.visual.groundingDetails).join(" ")}`;
    if (/mode\s*3|n\s*=\s*3|330\s*hz/i.test(blob) && /fifth\s+overtone/i.test(blob)) {
      issues.push(`${sc.id}: n=3 (330 Hz) is the 3rd harmonic / 2nd overtone, not the "fifth overtone"`);
      scenes.add(sc.id);
    }
    if (/(?:lift|pull|hold)\s+(?:the\s+)?(?:center|midpoint)/i.test(blob) && /pure\s+(?:\d+\s*[- ]?hertz|sine)/i.test(blob)) {
      issues.push(`${sc.id}: lifting only the center creates a triangular pluck (odd harmonics), not a pure single sine mode`);
      scenes.add(sc.id);
    }
    if (/(?:symmetric\s+)?center\s+pluck/i.test(blob) && /\bn\s*=\s*2\b/i.test(blob) && !/zero|vanish|drop|not|off[- ]center/i.test(blob)) {
      issues.push(`${sc.id}: symmetric center pluck has zero n=2 even harmonic coefficient`);
      scenes.add(sc.id);
    }
    if (/two\s+(?:wave|heat)\s+equations\s+(?:appear|pop\s+out)/i.test(sc.narration)) {
      issues.push(`${sc.id}: separation of variables yields two ORDINARY differential equations (ODEs), not two wave/heat equations`);
      scenes.add(sc.id);
    }
  }
  return {
    name: "math-claims",
    level: issues.length ? "fail" : "pass",
    detail: issues.length ? issues.join("; ") : "no known math/harmonic contradictions detected",
    scenes: [...scenes],
    ...(issues.length ? { fixInstruction: `Fix mathematical contradictions: ${issues.join("; ")}.` } : {}),
  };
}

/** Catch deictic narration referencing a symbol/term in an exponent or equation not actually visible on screen. */
export function checkOnScreenCrossRef(script: Script): GateResult {
  const issues: string[] = [];
  const scenes = new Set<string>();
  for (let i = 0; i < script.scenes.length; i++) {
    const sc = script.scenes[i];
    const prev = i > 0 ? script.scenes[i - 1] : null;
    const screenWindow = `${prev?.onScreen ?? ""} ${sc.onScreen ?? ""} ${prev?.visual.prompt ?? ""} ${sc.visual.prompt}`;
    if (/\bsee\s+n\s*(?:squared|\^2|²)\b/i.test(sc.narration) && !/n\s*(?:²|\^2|squared)/i.test(screenWindow)) {
      issues.push(`${sc.id}: says "see n squared" but neither ${prev?.id ?? sc.id} nor ${sc.id} displays n² on screen`);
      scenes.add(sc.id);
    }
    if (/\bsee\s+(?:that|this)\s+exponent\b/i.test(sc.narration) && !/\^|exp\(|e\^|²|⁻|\*\*/i.test(screenWindow)) {
      issues.push(`${sc.id}: references an exponent that is not visible on screen`);
      scenes.add(sc.id);
    }
  }
  return {
    name: "onscreen-crossref",
    level: issues.length ? "warn" : "pass",
    detail: issues.length ? issues.join("; ") : "narration cross-references match visible onScreen notation",
    scenes: [...scenes],
    ...(issues.length ? { fixInstruction: `Ensure every symbol or exponent referenced aloud (${[...scenes].join(", ")}) is explicitly printed on screen in that beat or the immediately preceding beat.` } : {}),
  };
}

/** Mode-specific teaching gates: example count + worked intermediate steps + math & cross-ref checks. */
export function checkTeachingGates(script: Script, topic: string, notes = "", bp?: NarrativeBlueprint | null): GateResult[] {
  const out: GateResult[] = [];
  const req = bp?.requestedCount ?? detectRequestedCount(topic, notes);
  if (req?.kind === "examples") {
    const exampleMarkers = script.scenes.filter(sc =>
      /\b(example\s*(?:\d+|one|two|three|four|1|2|3|4)|case\s*(?:\d+|one|two|three)|first example|second example|third example)\b/i.test(`${sc.onScreen ?? ""} ${sc.narration}`),
    );
    const ok = exampleMarkers.length >= req.count;
    out.push({
      name: "example-coverage",
      level: ok ? "pass" : "fail",
      detail: `${exampleMarkers.length}/${req.count} distinct requested example(s) labeled`,
      scenes: [],
      ...(!ok ? { fixInstruction: `Include at least ${req.count} clearly labeled worked examples (e.g. "Example 1:", "Example 2:") each with its own real-world object and intermediate steps.` } : {}),
    });
  }
  const hasStepsOrMath = script.scenes.some(sc =>
    /[=→]|->|\b(step\s*\d+|step\s+one|step\s+two|substitute|divide|multiply|apply|solve|plug\s+in|first,|second,|then,)\b/i.test(`${sc.onScreen ?? ""} ${sc.narration}`),
  );
  const claimsOneEquationForAll = /\bone equation (?:predicts|solves|describes) (?:them )?all\b/i.test(script.scenes.map(s => s.narration).join(" "));
  if (!hasStepsOrMath || claimsOneEquationForAll) {
    out.push({
      name: "worked-steps",
      level: claimsOneEquationForAll ? "fail" : "warn",
      detail: claimsOneEquationForAll
        ? "misleading overclaim: says one equation solves distinct phenomena"
        : "no explicit worked steps, transformations, or intermediate states found",
      scenes: [],
      fixInstruction: claimsOneEquationForAll
        ? "State clearly which method is shared and where each equation or scope differs — never claim one equation solves everything."
        : "Show concrete intermediate steps on screen (`=`, `→`, numbered steps, or real input→output values) instead of skipping straight to conclusions.",
    });
  } else {
    out.push({ name: "worked-steps", level: "pass", detail: "concrete intermediate steps/transformations present", scenes: [] });
  }
  out.push(checkMathClaims(script));
  out.push(checkOnScreenCrossRef(script));
  return out;
}

/** Mode-specific documentary gates: real timeline/place/actor anchors + uncertainty honesty. */
export function checkDocumentaryGates(script: Script): GateResult[] {
  const ANCHOR_RE = /\b(\d{3,4}\s*(?:BCE|CE|BC|AD)?|\d{1,2}(?:,\d{3})+|(?:January|February|March|April|May|June|July|August|September|October|November|December)|century|treaty|empire|king|queen|president|general|city|river|port|border|act|law|expedition|university|lab|paper)\b/i;
  const anchored = script.scenes.filter(sc => ANCHOR_RE.test(`${sc.onScreen ?? ""} ${sc.narration}`) || (/\b[A-Z][a-z]{2,}\b/.test(sc.narration.slice(1))));
  const minNeed = Math.max(2, Math.floor(script.scenes.length * 0.45));
  const ok = anchored.length >= minNeed;
  const out: GateResult[] = [{
    name: "timeline-anchors",
    level: ok ? "pass" : "warn",
    detail: `${anchored.length}/${script.scenes.length} scene(s) grounded with dates, places, or named actors`,
    scenes: [],
    ...(!ok ? { fixInstruction: "Anchor more documentary scenes with real verified dates/periods, named places, institutions, or people (in narration and onScreen date/place stamps)." } : {}),
  }];
  // Flag overconfident "exact year" claims on deep-time / DNA estimate topics (lesson from Fiscalo 04 vs Paladin 05).
  const all = script.scenes.map(s => s.narration).join(" ");
  const overclaim = /\bexact\s+year\b/i.test(all) && /\b(years?\s+ago|dna|mutat|ancient|ice\s+age|fossil)\b/i.test(all);
  out.push({
    name: "uncertainty-honesty",
    level: overclaim ? "warn" : "pass",
    detail: overclaim ? 'uses "exact year" for a broad deep-time/DNA estimate window' : "no overconfident exact-year claims on deep-time estimates",
    scenes: overclaim ? script.scenes.filter(sc => /\bexact\s+year\b/i.test(sc.narration)).map(sc => sc.id) : [],
    ...(overclaim ? { fixInstruction: 'State uncertainty honestly using an approximate range (e.g. "roughly", "between X and Y", or "around") instead of claiming an "exact year".' } : {}),
  });
  return out;
}

/** Mode-specific story gates: cast lock consistency + ending payoff. */
export function checkStoryGates(script: Script): GateResult[] {
  const out: GateResult[] = [];
  const locks = script.locks ?? [];
  const missingLockScenes = new Set<string>();
  for (const c of script.cast ?? []) {
    const lock = locks.find(l => l.id === c.id);
    if (!lock) continue;
    for (const sc of script.scenes) {
      const mentioned = new RegExp(`\\b${escapeRe(c.name)}\\b`, "i").test(`${sc.visual.prompt} ${asList(sc.visual.subjects).join(" ")}`);
      if (mentioned && !(sc.visual.uses ?? []).includes(lock.id)) missingLockScenes.add(sc.id);
    }
  }
  out.push({
    name: "cast-lock-consistency",
    level: missingLockScenes.size ? "warn" : "pass",
    detail: missingLockScenes.size
      ? `scene(s) ${[...missingLockScenes].join(", ")} depict a cast member without attaching their lock`
      : "cast continuity locks consistently attached",
    scenes: [...missingLockScenes],
    ...(missingLockScenes.size ? { fixInstruction: `Attach matching character lock IDs in visual.uses for ${[...missingLockScenes].join(", ")} so faces and clothes stay identical across shots.` } : {}),
  });
  const flatEnd = /^\s*(that's the end|the end\.?|thanks for watching)\s*$/i.test(script.cta);
  out.push({
    name: "ending-payoff",
    level: flatEnd ? "warn" : "pass",
    detail: flatEnd ? "ending CTA is flat instead of a loop, twist, question, or cliffhanger" : "ending lands with payoff/hook",
    scenes: [],
    ...(flatEnd ? { fixInstruction: "Replace the flat ending with a resonant question, callback to the hook, or cliffhanger." } : {}),
  });
  return out;
}

/** Run every deterministic gate relevant to this script, narrative mode, and selected StyleGrammar. */
export function runSceneGates(
  script: Script,
  opts: {
    mode: NarrativeMode;
    grammar: StyleGrammar;
    range: [number, number];
    topic: string;
    notes?: string;
    wps?: number;
    timing?: Timing | null;
    blueprint?: NarrativeBlueprint | null;
  },
): GateResult[] {
  const results: GateResult[] = [
    checkDurationBudget(script, opts.range, opts.wps, opts.timing),
    checkDemoNounLeak(script, opts.grammar),
    checkSceneGrounding(script),
    checkVisualDiversity(script),
    checkFillerCliches(script),
    checkBadSpeech(script),
  ];
  if (opts.mode === "teaching") results.push(...checkTeachingGates(script, opts.topic, opts.notes, opts.blueprint));
  else if (opts.mode === "documentary") results.push(...checkDocumentaryGates(script));
  else results.push(...checkStoryGates(script));
  return results;
}

/** Format failing/warning gates into one crisp repair instruction for reviseScript(). */
export function gateRepairInstruction(gates: GateResult[], includeWarns = false): string {
  const list = gates.filter(g => g.level === "fail" || (includeWarns && g.level === "warn"));
  if (!list.length) return "";
  return "Fix EVERY failing quality check below without breaking what already works:\n" +
    list.map((g, i) => `${i + 1}. [${g.name}${g.scenes.length ? ` · ${g.scenes.join(",")}` : ""}] ${g.detail}. ${g.fixInstruction ?? ""}`).join("\n");
}
