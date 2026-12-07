Script JSON shape (all fields required unless marked optional):
{
  "title": string, "format": "howto"|"animated-story"|"mythic", "hook": string,
  "styleBible": string (optional), "realisticAI": boolean (optional),
  "scenes": [{ "id": "s1", "narration": string, "onScreen": string (optional),
               "visual": { "prompt": string, "motion": "push-in"|"pull-out"|"pan-left"|"pan-right"|"rise"|"static" },
               "sfx": string (optional) }],
  "cta": string
}
`hook` must equal the opening words of scenes[0].narration.
