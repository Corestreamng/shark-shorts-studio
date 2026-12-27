export type FormatId = "howto" | "explainer" | "stickman-doc" | "animated-story" | "mythic" | "drama";
export const FORMAT_IDS: FormatId[] = ["explainer", "howto", "stickman-doc", "animated-story", "mythic", "drama"];
/** Narrative framing mode shared across script planning, deterministic gates, review rubric, and visuals. */
export type NarrativeMode = "teaching" | "documentary" | "story";
/** Visual engine override: "auto" follows the selected style's native engine. */
export type VisualEngine = "auto" | "scenes" | "film";

export interface Scene {
  id: string;
  /** Spoken narration for this scene. */
  narration: string;
  /** Short big on-screen text (step title, key number, date/place card). Optional. */
  onScreen?: string;
  /** What the viewer sees. `prompt` feeds the image/diagram/film generator; `motion` drives camera movement. */
  visual: {
    prompt: string;
    motion?: "push-in" | "pull-out" | "pan-left" | "pan-right" | "rise" | "static";
    /** Lock ids visible in this scene. */
    uses?: string[];
    /** Concrete place + era/time + lighting for this beat. Optional (populated by blueprint harness). */
    setting?: string;
    /** Exact topic/story-native people, creatures, objects, or mechanisms visible in this beat. */
    subjects?: string[];
    /** Observable physical action occurring during this beat. */
    action?: string;
    /** Visual state at beat start. */
    before?: string;
    /** Visual state at beat end (must visibly differ from `before`). */
    after?: string;
    /** 2-4 concrete details grounding the shot (dates/era attire, clues/props, equations/units). */
    groundingDetails?: string[];
    /** Optional flow handoff from the preceding shot (match cut, pan continuation, wipe). */
    transitionFromPrev?: string;
    /** What concept, historical fact, or plot beat this visual makes clear. */
    teaches?: string;
    /** Desired media kind for this scene ("video" triggers a guided prompt for user supply instead of video-gen). */
    mediaKind?: "code" | "image" | "gif" | "video";
    /** Optional explicit guided prompt when the scene calls for a video clip. */
    videoGuide?: { prompt: string; durationSeconds?: number; aspect?: "9:16" | "16:9"; camera?: string };
  };
  sfx?: string;
  /** On-screen presenter for this scene (see src/pipeline/presenters.ts). Optional; planned automatically when absent. */
  presenter?: { pose: "off" | "aside" | "host" | "subject"; mood?: string; gesture?: string; cue?: number };
  /** Dialogue formats: the spoken lines in order. `narration` is these texts joined (used for timing and captions). */
  lines?: Line[];
}

/** One spoken line. `speaker` is a cast id or "narrator". */
export interface Line { speaker: string; text: string }
/** Character definition supplied at brief/script-generation time before writing begins. */
export interface ConversationCharacter {
  name: string;
  /** Short personality/speaking trait brief, e.g. "curious, excitable friend" or "dry, calm engineer". */
  persona?: string;
  role?: "female" | "male" | "narrator";
  kokoroVoice?: string;
}
/** Style-specific conversational preset combining characters, voices, and dynamic tone. */
export interface PersonalityPreset {
  id: string;
  label: string;
  blurb: string;
  dynamicTone: string;
  characters: ConversationCharacter[];
}
/** Script generation controls for conversational / multi-speaker videos. */
export interface ConversationOptions {
  /** Have speakers call each other by name when relevant (e.g. hook, reaction, sign-off), not on every line. Default: true. */
  addressByName?: boolean;
  /** Give speakers distinct personality, reactions, and banter rather than flat Q&A bots. Default: true. */
  characterDepth?: boolean;
  /** Optional style-level personality preset id chosen in the Script step. */
  presetId?: string;
  /** Optional conversational dynamic / tone ("banter", "investigative", "deadpan", "socratic", "pitch-skeptic", "documentary"). */
  dynamicTone?: string;
  /** Optional upfront character presets / personalities for the script writer. */
  characters?: ConversationCharacter[];
}
/** A character in a dialogue format. `voice` picks the default role; explicit engine voices override per character. */
export interface CastMember {
  id: string;
  name: string;
  voice: "female" | "male" | "narrator";
  /** Character personality / speaking vibe preserved across edits and revisions. */
  persona?: string;
  /** Optional explicit Kokoro voice id for this character (e.g. "am_adam", "bm_george"). */
  kokoroVoice?: string;
  /** Optional explicit Piper voice model path/name for this character. */
  piperModel?: string;
  /** Optional explicit ElevenLabs voice id for this character. */
  elevenlabsVoiceId?: string;
  look?: string;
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
  cast?: CastMember[];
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
  theme: { ground: string; ink: string; accent: string; accent2: string; font: string; captionStyle: "pop" | "bar" | "bar-light" | "serif-fill" | "sans-fill" | "paper-card" | "arcade-outline" };
  /** Informational format: research an evidence pack first and only state sourced facts. */
  factual?: boolean;
  /** Art style used when the project doesn't pick one. */
  defaultStyle?: string;
  /** Scenes carry cast dialogue (`lines`) voiced per character. */
  dialogue?: boolean;
  /** Whether outputs need AI disclosure on upload. */
  requiresAIDisclosure: boolean;
  /** How many words max per caption chunk. */
  captionChunk: number;
}

export interface StudioConfig {
  channel: { name: string; handle: string; niche: string; watermark: boolean };
  providers: { llm: string; tts: string; image: string };
  voice: { piperModel?: string; kokoroVoice?: string; elevenlabsVoiceId: string; wordsPerSecond: number; language: string;
    /** This video only: below 1 is faster, above 1 is slower. */
    speed?: number;
    /** Per-role voices for dialogue formats; missing roles fall back to the main voice. */
    roles?: Partial<Record<"female" | "male" | "narrator", { piperModel?: string; kokoroVoice?: string; elevenlabsVoiceId?: string }>>;
    /** Narration pace (see src/pipeline/pace.ts). Missing fields use the measured defaults. */
    pace?: { lengthScale?: number; sentencePause?: number; sceneTail?: number; wordsPerSecond?: number } };
  /** Default on-screen presenter ("none" = off). */
  presenter?: { id: string; side?: "left" | "right" | "auto"; frequency?: "rare" | "normal" | "often"; vary?: boolean; prop?: string };
  video: { width: number; height: number; fps: number };
  audio: { targetLufs: number; musicVolume: number };
  styleDefaults?: Record<string, string>;
  /** What each new video starts with. Written into the video when it is created, so changing it never touches older videos. */
  newVideo?: NewVideoDefaults;
}

export interface NewVideoDefaults {
  style?: string;
  durationSeconds?: number;
  kokoroVoice?: string;
  /** Below 1 is faster, above 1 is slower. */
  voiceSpeed?: number;
  presenter?: "none" | { id: string; side?: "left" | "right" | "auto"; frequency?: "rare" | "normal" | "often" };
  channel?: { name?: string; handle?: string; niche?: string };
}
