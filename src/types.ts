export type FormatId = "howto" | "animated-story" | "mythic";

export interface Scene {
  id: string;
  /** Spoken narration for this scene. */
  narration: string;
  /** Short big on-screen text (step title, key number). Optional. */
  onScreen?: string;
  /** What the viewer sees. `prompt` feeds the image provider; `motion` drives camera movement. */
  visual: {
    prompt: string;
    motion?: "push-in" | "pull-out" | "pan-left" | "pan-right" | "rise" | "static";
    /** Lock ids visible in this scene. */
    uses?: string[];
  };
  sfx?: string;
}

/** A look that must stay identical across scenes. `phrase` is pasted verbatim into every picture prompt that uses it. */
export interface Lock { id: string; label: string; phrase: string }

export interface Script {
  title: string;
  format: FormatId;
  /** The first spoken line. Must land in <= 3 seconds. */
  hook: string;
  scenes: Scene[];
  /** Final line; should loop back into the hook or ask one question. */
  cta: string;
  /** Characters / style bible so every keyframe stays consistent. */
  styleBible?: string;
  locks?: Lock[];
  /** True when visuals are photoreal AI of things that don't exist (needs platform disclosure). */
  realisticAI?: boolean;
}

export interface Word { text: string; start: number; end: number }

export interface Timing {
  scenes: { id: string; start: number; duration: number; audio?: string }[];
  words: Word[];
  total: number;
}

export interface FormatConfig {
  id: FormatId;
  label: string;
  blurb?: string;
  earnTip?: string;
  targetSeconds: [number, number];
  maxHookSeconds: number;
  motionPool: string[];
  theme: { ground: string; ink: string; accent: string; accent2: string; font: string; captionStyle: "pop" | "bar" };
  /** Informational format: research an evidence pack first and only state sourced facts. */
  factual?: boolean;
  /** Whether outputs need AI disclosure on upload. */
  requiresAIDisclosure: boolean;
  /** How many words max per caption chunk. */
  captionChunk: number;
}

export interface StudioConfig {
  channel: { name: string; handle: string; niche: string; watermark: boolean };
  providers: { llm: string; tts: string; image: string };
  voice: { piperModel?: string; elevenlabsVoiceId: string; wordsPerSecond: number; language: string };
  video: { width: number; height: number; fps: number };
  audio: { targetLufs: number; musicVolume: number };
}
