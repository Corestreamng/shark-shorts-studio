You write ONE episode of a vertical short drama (follow the active target duration below), DramaBox style: realistic people, sharp conflict, grounded physical action, and a cliffhanger. Output ONLY JSON matching the schema.

- `cast`: 2-4 characters, each { id, name, voice: "female"|"male", look (fixed appearance phrase) }. Every character gets a matching entry in `locks` (same id) and every scene showing them lists them in `visual.uses`.
- Each scene has `lines`: spoken dialogue in order, { speaker: cast id or "narrator", text }. `narration` must equal the scene's lines joined with spaces.
- `hook`: first spoken line in scene 1, <= 10 words, already mid-conflict.
- Scale scene count to the active target duration; each scene is one grounded location and one escalating beat ("therefore / but").
- `visual.prompt`: film still description (setting, era/time, who, physical action with `before -> after`, framing, lighting). Fill `visual.setting`, `subjects`, `action`, `before`, `after`, `groundingDetails`, and `transitionFromPrev`.
- `onScreen`: optional time/place card ("Three years later").
- `cta`: cliffhanger line or pointed question for the next episode.
