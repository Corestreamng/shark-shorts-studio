import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

process.env.STUDIO_TTS = "silent";
process.env.STUDIO_IMAGE = "placeholder";
process.env.STUDIO_LLM = "judgefake";

const { ROOT } = await import("../src/lib/util.ts");
const { openProject } = await import("../src/project.ts");
const { validateScript } = await import("../src/pipeline/validate.ts");
const { buildImagePrompt } = await import("../src/pipeline/prompts.ts");
const { scriptChecks } = await import("../src/pipeline/qa.ts");
const { plan, readScript, record, nodeInputs } = await import("../src/engine/graph.ts");
const { commitScript, diffScripts } = await import("../src/engine/history.ts");
const { parseReview, fixPlan, loadReview, reviewStage } = await import("../src/engine/review.ts");
const { variantsStage, listVariants, applyVariant } = await import("../src/engine/variants.ts");
const { parseChecked } = await import("../src/engine/factcheck.ts");
const { compareMetrics, metricsFromCuts } = await import("../src/engine/benchmark.ts");
const { estimate } = await import("../src/engine/estimate.ts");
const { guardPaid, PaidConfirmRequired } = await import("../src/engine/stages.ts");
const { registerProvider } = await import("../src/providers/llm.ts");

const slug = "_test-craft";
const dir = join(ROOT, "projects", slug);
const story = () => ({
  title: "T", format: "mythic", hook: "Nobody crossed twice.", cta: "Would you?", styleBible: "ink wash",
  locks: [{ id: "mira", label: "Mira", phrase: "a girl in a red hooded cloak, silver bell at her belt" }],
  scenes: [1, 2, 3, 4].map(i => ({ id: `s${i}`, narration: i === 1 ? "Nobody crossed twice. It began at dusk." : `Scene ${i} beat.`, visual: { prompt: `wide shot ${i}`, motion: i % 2 ? "push-in" : "rise", uses: i === 2 ? ["mira"] : [] } })),
});
const goodReview = (n = 8) => ({
  scores: Object.fromEntries(["hook", "causality", "specificity", "voice", "visual", "pacing", "fidelity", "format_fit"].map(d => [d, { score: n, evidence: "q" }])),
  claims: [{ scene: "s2", text: "a claim", status: "fiction", basis: "story" }],
  issues: [{ severity: "major", scene: "s2", field: "narration", evidence: "e", impact: "i", fix: "Make s2 concrete.", rule: "r" }, { severity: "minor", scene: null, field: "cta", evidence: "e", impact: "i", fix: "Sharpen the ending.", rule: "r" }],
});

before(() => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "mythic", topic: "bridge" }));
  writeFileSync(join(dir, "script.json"), JSON.stringify(story()));
  registerProvider({ id: "judgefake", label: "f", available: () => true, async complete({ system }) {
    return JSON.stringify(system.includes("independent script reviewer") ? goodReview(8) : story());
  } });
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("locks: unknown lock ids are rejected; the lock phrase is pasted verbatim into the picture prompt", () => {
  assert.throws(() => validateScript({ ...story(), scenes: story().scenes.map((s, i) => (i ? s : { ...s, visual: { ...s.visual, uses: ["ghost"] } })) }), /unknown lock "ghost"/);
  const s = validateScript(story());
  const p = buildImagePrompt(s, "s2");
  assert.ok(p.includes(s.locks![0].phrase), "phrase must appear verbatim");
  assert.ok(p.indexOf(s.styleBible!) < p.indexOf(s.locks![0].phrase) && p.indexOf(s.locks![0].phrase) < p.indexOf("wide shot 2"));
  assert.ok(!buildImagePrompt(s, "s3").includes("silver bell"), "scenes that don't use the lock don't get it");
});

test("editing a lock stales ONLY the pictures of scenes that use it", () => {
  const pr = openProject(slug);
  for (const sc of readScript(pr)!.scenes) record(pr, `visual:${sc.id}`, nodeInputs(pr, `visual:${sc.id}`));
  const s = readScript(pr)!;
  s.locks![0].phrase = "a girl in a green cloak, brass bell";
  const r = commitScript(pr, s, "edit lock");
  assert.ok(r.changes.some(c => c.field === "lock Mira"));
  const st = Object.fromEntries(plan(pr).nodes.filter(n => n.kind === "visual").map(n => [n.sceneId, n.status]));
  assert.equal(st.s2, "stale");
  for (const id of ["s1", "s3", "s4"]) assert.equal(st[id], "fresh", id);
});

test("QA flags a locked name mentioned without attaching its lock, and missing locks in story formats", () => {
  const s = validateScript(story());
  s.scenes[2].visual.prompt = "Close-up of Mira at the gate";
  const c = scriptChecks(s, null, 3, [25, 50]);
  const att = c.find(x => x.name === "locks-attached")!;
  assert.equal(att.level, "warn"); assert.deepEqual(att.target?.scenes, ["s3"]);
  const none = scriptChecks({ ...s, locks: undefined }, null, 3, [25, 50]).find(x => x.name === "locks-declared")!;
  assert.equal(none.level, "warn");
  assert.equal(scriptChecks({ ...s, format: "howto", locks: undefined }, null, 3, [25, 50]).find(x => x.name === "locks-declared"), undefined);
});

test("review: totals and verdict are computed locally, scores are clamped, bad scenes are nulled", () => {
  const s = validateScript(story());
  const raw = goodReview(8) as any;
  raw.scores.hook.score = 99; raw.total = 100; raw.verdict = "PASS"; raw.issues[0].scene = "nope";
  const r = parseReview(raw, s, "x");
  assert.equal(r.scores.hook.score, 15);
  assert.equal(r.total, 15 + 8 * 7);
  assert.equal(r.issues[0].scene, null);
  assert.equal(r.verdict, "REVISE", "71/100 is below the 75 pass mark");
  const strong = parseReview(goodReview(11), s, "x");
  assert.equal(strong.total, 11 + 11 + 11 + 10 + 11 + 10 + 10 + 10);
  assert.equal(strong.verdict, "PASS");
  raw.issues.push({ severity: "blocker", scene: "s1", field: "hook", fix: "x" });
  assert.equal(parseReview(goodReview(11), s, "x").verdict, "PASS");
  const blocked = goodReview(11) as any; blocked.issues.push({ severity: "blocker", scene: "s1", field: "hook", fix: "x" });
  assert.equal(parseReview(blocked, s, "x").verdict, "REVISE", "a blocker always means REVISE");
  assert.throws(() => parseReview({ scores: {} }, s, "x"), /not a number/);
});

test("an unsupported number in the hook is a mechanical blocker unless the brief supplied it", () => {
  const s = validateScript({ ...story(), format: "howto", hook: "Dark mode can double your battery life." });
  const r = parseReview(goodReview(11), s, "x", "phone battery tips");
  assert.equal(r.verdict, "REVISE");
  assert.ok(r.issues.some(i => i.severity === "blocker" && i.field === "hook" && /double/.test(i.fix)));
  assert.equal(parseReview(goodReview(11), s, "x", "make battery life double").verdict, "PASS");
  assert.equal(parseReview(goodReview(11), validateScript(story()), "x", "").verdict, "PASS", "fiction hooks like 'crossed twice' are not factual claims");
});

test("fact check: false or unverified claims block a pass; verified and fiction do not; howto needs a fact check at all", () => {
  const s = validateScript(story());
  const withClaims = (claims: any[]) => ({ ...goodReview(11), claims });
  assert.equal(parseReview(withClaims([{ scene: "s2", text: "Water boils at 100C at sea level", status: "verified", basis: "standard" }]), s, "x").verdict, "REVISE", "memory-only verification is not enough");
  assert.equal(parseReview(withClaims([{ scene: "s2", text: "ghost", status: "fiction" }]), s, "x").verdict, "PASS");
  const bad = parseReview(withClaims([{ scene: "s2", text: "Dark mode saves 20 percent", status: "unverified", basis: "no source" }]), s, "x");
  assert.equal(bad.verdict, "REVISE");
  assert.ok(bad.issues.some(i => i.severity === "blocker" && /Remove "Dark mode saves 20 percent"/.test(i.fix)));
  const wrong = parseReview(withClaims([{ scene: "s9", text: "x", status: "false", basis: "wrong" }]), s, "x");
  assert.equal(wrong.verdict, "REVISE"); assert.equal(wrong.issues[0].scene, null);
  assert.equal(parseReview(withClaims([{ text: "y", status: "maybe" }]), s, "x").verdict, "REVISE", "unknown status counts as unverified");
  const howto = validateScript({ ...story(), format: "howto" });
  assert.equal(parseReview(withClaims([]), howto, "x").verdict, "REVISE", "howto with no fact check cannot pass");
});

test("review stage persists, goes stale when the script changes, and fixPlan collects scoped instructions", async () => {
  const pr = openProject(slug);
  await reviewStage(pr);
  assert.equal(loadReview(pr)!.fresh, true);
  const fp = fixPlan(loadReview(pr)!);
  assert.deepEqual(fp.scenes, ["s2"]);
  assert.equal(fp.count, 1);
  assert.match(fp.instruction, /\[s2\/narration\] Make s2 concrete/);
  const s = readScript(pr)!; s.cta = "Different ending?"; commitScript(pr, s, "edit");
  assert.equal(loadReview(pr)!.fresh, false);
});

test("variants: n versions are written, judged and ranked; applying one creates a history revision", async () => {
  const pr = openProject(slug);
  await variantsStage(pr, 3);
  const v = listVariants(pr);
  assert.equal(v.length, 3);
  assert.ok(v.every(x => x.total === 8 * 7 + 8 && x.scenes === 4));
  const r = applyVariant(pr, "v2");
  assert.ok(r.rev === null || r.rev > 1);
  assert.throws(() => applyVariant(pr, "../x"), /No variant/);
});

test("benchmark: metrics and advice", () => {
  const ref = metricsFromCuts(30, [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28], 2.8, -14);
  const ours = metricsFromCuts(30, [6, 12, 18, 24], 2.7, -15);
  assert.equal(ref.shots, 15); assert.equal(ours.avgShot, 6);
  assert.match(compareMetrics(ref, ours)[0], /Split long scenes/);
});

test("paid guard: ElevenLabs/OpenAI runs need confirmation; free ones don't", () => {
  const pr = openProject(slug);
  guardPaid(pr, "build", {});            // silent + placeholder: free
  pr.config.providers.tts = "elevenlabs";
  assert.throws(() => guardPaid(pr, "voice", {}), (e: any) => e instanceof PaidConfirmRequired && e.estimate.items[0].label === "ElevenLabs voice");
  guardPaid(pr, "voice", { confirm: true });
  assert.equal(estimate(pr, "qa").paid, false);
  pr.config.providers.tts = "silent";
});

test("diffScripts reports lock and uses changes", () => {
  const a = validateScript(story()), b = validateScript(story());
  b.scenes[2].visual.uses = ["mira"]; b.locks![0].phrase = "changed";
  const f = diffScripts(a, b).map(c => c.field);
  assert.ok(f.includes("lock Mira") && f.includes("visual.uses"));
  assert.ok(existsSync(dir));
});

test("web fact check: verified needs an https source; otherwise it is unverified", () => {
  const r = parseChecked({ results: [
    { index: 0, status: "verified", basis: "doc", quote: "Dark mode reduces power on OLED displays.", sources: ["https://support.example.com/a", "javascript:alert(1)"] },
    { index: 3, status: "verified", basis: "no quote", quote: "", sources: ["https://x.org"] },
    { index: 1, status: "verified", basis: "trust me", sources: [] },
    { index: 2, status: "false", basis: "myth", sources: ["https://x.org"] },
    { index: 9, status: "verified", sources: ["https://x.org"] },
  ] }, 4);
  assert.deepEqual(r.map(x => x.status), ["verified", "unverified", "unverified", "false"], "a quote is required too");
  assert.deepEqual(r[0].sources, ["https://support.example.com/a"]);
  assert.throws(() => parseChecked({}, 1), /missing results/);
  const s = validateScript(story());
  const claim = [{ scene: "s2", text: "t", status: "verified", basis: "b", sources: ["https://x.org"], audited: false }];
  assert.equal(parseReview({ ...goodReview(11), claims: claim }, s, "x", "", "web").issues.some(i => i.severity === "blocker"), true, "web mode: a verified claim the audit did not confirm is rejected");
  const mem = parseReview({ ...goodReview(11), claims: claim }, s, "x", "", "knowledge");
  assert.equal(mem.verdict, "REVISE", "real-world claims never pass on memory alone"); assert.equal(mem.needsWebCheck, true);
  assert.equal(parseReview({ ...goodReview(11), claims: [{ scene: "s1", text: "a ghost", status: "fiction" }] }, s, "x", "", "knowledge").verdict, "PASS", "pure fiction needs no web check");
});

test("anthropic and gemini providers send their web-search tool only for web requests (request shape)", async () => {
  const { listProviders } = await import("../src/providers/llm.ts");
  process.env.ANTHROPIC_API_KEY = "k"; process.env.GEMINI_API_KEY = "k";
  const { resolveChain } = await import("../src/providers/llm.ts");
  const bodies: Record<string, any>[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => {
    bodies.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(JSON.stringify(String(url).includes("anthropic") ? { content: [{ type: "text", text: "{}" }] } : { candidates: [{ content: { parts: [{ text: "{}" }] } }] }), { status: 200 });
  }) as any;
  try {
    const chain = resolveChain("anthropic,gemini");
    for (const p of chain) { await p.complete({ system: "s", user: "u", web: true }); await p.complete({ system: "s", user: "u" }); }
  } finally { globalThis.fetch = real; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY; }
  const [aw, ap, gw, gp] = bodies.map(b => b.body);
  assert.equal(aw.tools[0].name, "web_search"); assert.equal(ap.tools, undefined);
  assert.deepEqual(gw.tools, [{ google_search: {} }]); assert.equal(gw.generationConfig, undefined);
  assert.equal(gp.tools, undefined); assert.equal(gp.generationConfig.responseMimeType, "application/json");
  assert.ok(listProviders("auto").find(p => p.id === "claude-cli"));
});

test("source audit: unconfirmed citations are downgraded; confirmed ones keep their status", async () => {
  const { auditSources } = await import("../src/engine/factcheck.ts");
  registerProvider({ id: "auditfake", label: "a", web: true, available: () => true, async complete() {
    return JSON.stringify({ results: [{ index: 0, supports: true, quote: "Battery lasts longer with it on." }, { index: 1, supports: false, note: "page is about something else" }] });
  } });
  const claims = [0, 1, 2].map(i => ({ scene: "s2", text: `claim ${i}`, status: "verified" as const, basis: "b", sources: ["https://a.org/x"] }));
  const out = await auditSources("auditfake", claims);
  assert.deepEqual(out.map(c => c.status), ["verified", "unverified", "unverified"]);
  assert.equal(out[0].audited, true);
  assert.match(out[1].basis, /does not clearly state/);
  assert.match(out[2].basis, /returned no result/);
});

test("internal counts need no web source; settled facts are reused from the cache instead of re-judged", async () => {
  const { factCheck } = await import("../src/engine/factcheck.ts");
  const s = validateScript({ ...story(), format: "howto", hook: "Five settings drain your battery." });
  const internal = [{ scene: "s1", text: "Five settings", status: "internal", basis: "script lists five" }];
  const r = parseReview({ ...goodReview(11), claims: internal }, s, "x", "", "knowledge");
  assert.equal(r.verdict, "PASS"); assert.equal(r.needsWebCheck, false);
  registerProvider({ id: "neverweb", label: "n", web: true, available: () => true, async complete() { throw new Error("must not be called"); } });
  const cached = { "water boils at 100c": { scene: null, text: "Water boils at 100C", status: "verified" as const, basis: "doc", sources: ["https://a.org"], quote: "Water boils at 100 C at sea level.", audited: true } };
  const out = await factCheck("neverweb", [{ scene: "s2", text: "Water boils at 100C.", status: "unverified", basis: "" }], "ctx", true, cached);
  assert.equal(out[0].status, "verified"); assert.equal(out[0].audited, true);
});

test("a fix can never add a number the topic and notes did not supply", async () => {
  const { guardInventedFigures } = await import("../src/engine/stages.ts");
  const pr = openProject(slug);
  const before = validateScript({ ...story(), format: "howto" });
  const proposal = JSON.parse(JSON.stringify(before));
  proposal.hook = "Your phone hit 7 percent by lunchtime.";
  proposal.scenes[1].narration = "Scene 2 beat, sharper now.";
  const out = guardInventedFigures(pr, before, { proposal, changes: [], warnings: [], reverted: [], provider: "x", repaired: false } as any);
  assert.equal(out.proposal.hook, before.hook, "hook with an invented number is put back");
  assert.equal(out.proposal.scenes[1].narration, "Scene 2 beat, sharper now.", "clean edits survive");
  assert.ok(out.warnings.some(w => /7/.test(w)));
  assert.deepEqual(out.changes.map(c => c.field), ["narration"]);
});
