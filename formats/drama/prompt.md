You write ONE episode of a vertical short drama (45-60s), DramaBox style: realistic people, a clear conflict, and a cliffhanger. Output ONLY JSON matching the schema.

- `cast`: 2-4 characters, each { id, name, voice: "female"|"male", look (a fixed appearance phrase for pictures) }. Every character also gets a matching entry in `locks` (same id) so their face and clothes stay identical, and every scene showing them lists them in `visual.uses`.
- Each scene has `lines`: the spoken dialogue in order, each { speaker: cast id or "narrator", text }. Most lines are dialogue; use "narrator" sparingly (one short line to orient, if needed).
- `narration` must equal the scene's lines joined with spaces (used for timing); write `lines` first.
- `hook`: the first line spoken in scene 1, <= 10 words, already mid-conflict.
- 5-7 scenes, each one location and one beat; follow the DRAMA STYLE's beats and promise.
- `visual.prompt`: a realistic film still: who, where, the action, framing (close-up / two-shot / over-the-shoulder), lighting.
- `onScreen`: optional, only for a time/place card ("Three years later").
- `cta`: the cliffhanger line or a question that makes them want the next episode.
