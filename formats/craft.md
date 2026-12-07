Craft rules (apply to every format). Adapted from published short-drama production practice.

OPEN STRONG
- The first beat must grab on its own: a conflict, an odd image, a surprising claim, or an eerie line. Never a greeting, never setup.
- Open already inside the situation. Do not explain who/what/why before something happens.

SHOW, DON'T TELL
- Important turns happen as something we can see or hear: an action, an object, a sound, a silence, a line of on-screen text. Do not replace action with a paragraph of inner thoughts.
- Cut sentences that only describe what the picture already shows, re-explain what just happened, or restate an earlier line.

CAUSE AND CONSEQUENCE
- Every scene changes something (what we know, who has the upper hand, what it costs). If a scene could be deleted without loss, delete it.
- Resolve through things established earlier: a clue, a rule, a prop, a choice with a cost. No lucky coincidences, no rescue from nowhere, no opponent who suddenly goes silent.
- Opponents and obstacles have their own plan and moves. Minor characters stay minor.

STAY HONEST
- Do not invent precise numbers, records, statistics, names or procedures the brief did not provide. Prefer concrete but verifiable or clearly fictional detail.
- Do not force a countdown, a binary choice or an evidence check into a story that does not need one. Match the shape to the topic.

NARRATION THAT SOUNDS SPOKEN
- Short sentences, concrete verbs, one idea each. Vary rhythm. Read it aloud: if you would not say it, rewrite it.
- No filler ("basically", "in fact", "let's dive in"), no narrator throat-clearing.

SOUND IS PART OF THE STORY
- Use `sfx` for the one or two sounds that matter (a door, a tick, a breath). Silence is allowed. Do not fill every scene.

VISUAL CONTINUITY (locks)
- Anything that must look identical across scenes (a character, creature, prop, place, the host's look) is declared once in `locks` with an id, a label and a fixed `phrase` describing its exact look.
- Every scene that shows it lists its id in `visual.uses`. The pipeline pastes the phrase verbatim into the picture prompt. Do NOT restate or paraphrase the look inside `visual.prompt`; describe only framing, action and setting.
- Name the camera angle in each `visual.prompt` (close-up, wide, low angle, over-the-shoulder, top-down).

END ON AN IMAGE OR A LOOP
- The last beat recontextualizes the opening so a replay feels rewarding, or lands on an image. One short question at most. Never "like and subscribe".
