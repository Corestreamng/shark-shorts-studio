Script JSON shape (all fields required unless marked optional):
{
  "title": string, "format": "howto"|"animated-story"|"mythic", "hook": string,
  "styleBible": string (optional), "realisticAI": boolean (optional),
  "locks": [{ "id": "mira", "label": "Mira", "phrase": "exact fixed look, 15-35 words" }]   (optional, strongly recommended for stories),
  "scenes": [{ "id": "s1", "narration": string, "onScreen": string (optional),
               "visual": { "prompt": string (framing, action, setting only), "motion": "push-in"|"pull-out"|"pan-left"|"pan-right"|"rise"|"static", "uses": ["mira"] (optional lock ids shown in this scene) },
               "sfx": string (optional) }],
  "cta": string
}
`hook` must equal the opening words of scenes[0].narration.
