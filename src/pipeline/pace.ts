/**
 * Narration pace: how fast the voice speaks and how it breathes.
 *
 * Defaults were measured against a reference long-form explainer: it speaks at ~2.2 words/s while talking, with
 * frequent short gaps (median ~0.55 s, none over 1 s). Piper at lengthScale 1.45 with 0.3 s between sentences and
 * 0.35 s after each scene lands at ~2.5 words/s while talking, median gap ~0.65 s, no gap over 1 s, and ~2.0 words/s
 * overall (pauses included) — which is what the script's word budget uses.
 *
 * Piper needs that slowing to sound unhurried; natural engines (Kokoro, ElevenLabs) already breathe, so their
 * defaults run near natural speed with short pauses: slowing them is what makes narration sound dragged.
 * Kokoro measured 2.8-3.2 words/s overall (GPS sample 2.77, moon-drift script 3.17), so its script budget is 3.0.
 *
 * Order: the engine's default < settings saved for that engine (config voice.pace) < the art style's delivery.
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson, round, writeJson, WORK } from "../lib/util.ts";
import { synthesize } from "../providers/tts.ts";
import type { StudioConfig } from "../types.ts";

export interface Pace { lengthScale: number; sentencePause: number; sceneTail: number; wordsPerSecond: number }

export const DEFAULT_PACE: Pace = { lengthScale: 1.45, sentencePause: 0.3, sceneTail: 0.35, wordsPerSecond: 2.0 };
const ENGINE_PACE: Record<string, Pace> = {
  piper: DEFAULT_PACE,
  kokoro: { lengthScale: 0.95, sentencePause: 0.15, sceneTail: 0.25, wordsPerSecond: 2.65 },
  elevenlabs: { lengthScale: 1, sentencePause: 0, sceneTail: 0.25, wordsPerSecond: 2.6 },
};
export const enginePace = (engine: string): Pace => ENGINE_PACE[engine] ?? { lengthScale: 1, sentencePause: 0.15, sceneTail: 0.3, wordsPerSecond: 2.4 };
export const PACE_LIMITS: Record<keyof Pace, [number, number]> = { lengthScale: [0.7, 2.0], sentencePause: [0, 1.5], sceneTail: [0, 2], wordsPerSecond: [1, 4] };
export const SAMPLE_TEXT = "Your phone's clock and a GPS satellite's clock disagree. Every day, the satellite gains about thirty-eight microseconds. That sounds tiny. It isn't.";

/** Clamp and fill a partial pace. Unknown or out-of-range values never reach the voice engine. */
export function cleanPace(p: Partial<Record<keyof Pace, unknown>> | undefined, base: Pace = DEFAULT_PACE): Pace {
  const out = { ...base };
  for (const k of Object.keys(PACE_LIMITS) as (keyof Pace)[]) {
    const v = Number(p?.[k]);
    if (p?.[k] !== undefined && p?.[k] !== null && Number.isFinite(v)) out[k] = round(Math.min(PACE_LIMITS[k][1], Math.max(PACE_LIMITS[k][0], v)));
  }
  return out;
}

export function paceOf(cfg: StudioConfig, styleDelivery?: Partial<Pace> | null): Pace {
  const engine = cfg.providers.tts;
  const saved = cfg.voice.pace as (Partial<Pace> & { engine?: string }) | undefined;
  // A pace saved for another engine doesn't carry over (Piper's 1.45 would drag Kokoro).
  const mine = saved && (saved.engine ?? "piper") === engine ? saved : undefined;
  const pace = cleanPace(styleDelivery ?? undefined, cleanPace(mine, enginePace(engine)));
  // A speed chosen for one video applies on top of whatever the look and the studio settings say.
  const speed = cfg.voice.speed;
  return speed && speed !== 1 ? cleanPace({ ...pace, lengthScale: pace.lengthScale * speed, wordsPerSecond: pace.wordsPerSecond / speed }) : pace;
}

/** Say a sample with a pace and measure it, so a setting can be heard before it is saved. */
export async function previewPace(cfg: StudioConfig, pace: Partial<Pace>, text = SAMPLE_TEXT, voice?: string) {
  const p = cleanPace(pace, paceOf(cfg));
  const t = String(text || SAMPLE_TEXT).replace(/\s+/g, " ").trim().slice(0, 400);
  const dir = join(WORK, ".cache");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const v = await synthesize(cfg.providers.tts, t, join(dir, "pace-preview"), { ...cfg.voice, ...(voice ? { kokoroVoice: voice, piperModel: cfg.providers.tts === "piper" ? voice : cfg.voice.piperModel } : {}), lengthScale: p.lengthScale, sentencePause: p.sentencePause });
  const words = t.split(/\s+/).filter(Boolean).length;
  const withTail = v.duration + p.sceneTail;
  return { pace: p, text: t, file: v.file, duration: round(v.duration), words,
    /** effective rate as it would play in a video (pauses + scene tail included) */
    wordsPerSecond: round(words / withTail), engine: cfg.providers.tts,
    note: ["piper", "kokoro"].includes(cfg.providers.tts) ? "" : `Speed and pauses apply to Piper and Kokoro; "${cfg.providers.tts}" uses its own delivery.` };
}

/** Save a pace to the local settings (null = back to the measured defaults). Returns the pace now in effect. */
export function savePace(p: Partial<Pace> | null, engine = "piper"): Pace {
  const f = join(WORK, "config", "studio.local.json");
  const cur = existsSync(f) ? readJson<any>(f) : {};
  cur.voice ??= {};
  const prev = cur.voice.pace && (cur.voice.pace.engine ?? "piper") === engine ? cur.voice.pace : undefined;
  if (p === null) delete cur.voice.pace; else cur.voice.pace = { ...cleanPace(p, cleanPace(prev, enginePace(engine))), engine };
  writeJson(f, cur);
  return p === null ? enginePace(engine) : cleanPace(cur.voice.pace);
}
